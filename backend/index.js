const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDb, initDb } = require('./database');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET || 'secret123';

// Middleware to verify JWT
const auth = (req, res, next) => {
  const token = req.header('Authorization')?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Access denied' });
  try {
    const verified = jwt.verify(token, JWT_SECRET);
    req.user = verified;
    next();
  } catch (err) {
    res.status(400).json({ error: 'Invalid token' });
  }
};

const isAdmin = (req, res, next) => {
  if (req.user.role !== 'Admin') return res.status(403).json({ error: 'Admin access required' });
  next();
};

// --- Auth Routes ---
app.post('/api/auth/register', async (req, res) => {
  const { name, email, password, role } = req.body;
  try {
    const db = await getDb();
    const existing = await db.get('SELECT * FROM users WHERE email = ?', [email]);
    if (existing) return res.status(400).json({ error: 'Email already exists' });
    
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await db.run(
      'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
      [name, email, hashedPassword, role || 'Member']
    );
    res.status(201).json({ message: 'User created successfully', id: result.lastID });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const db = await getDb();
    const user = await db.get('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) return res.status(400).json({ error: 'Invalid email or password' });
    
    const validPass = await bcrypt.compare(password, user.password);
    if (!validPass) return res.status(400).json({ error: 'Invalid email or password' });
    
    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '1d' });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Users Routes ---
app.get('/api/users', auth, async (req, res) => {
  try {
    const db = await getDb();
    const users = await db.all('SELECT id, name, email, role FROM users');
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Project Routes ---
app.get('/api/projects', auth, async (req, res) => {
  try {
    const db = await getDb();
    let projects = await db.all(`
      SELECT p.*, COUNT(t.id) as task_count 
      FROM projects p 
      LEFT JOIN tasks t ON p.id = t.project_id 
      GROUP BY p.id
    `);
    res.json(projects);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/projects', auth, isAdmin, async (req, res) => {
  const { name, description, memberIds } = req.body;
  try {
    const db = await getDb();
    const result = await db.run(
      'INSERT INTO projects (name, description, created_by) VALUES (?, ?, ?)',
      [name, description, req.user.id]
    );
    const projectId = result.lastID;
    
    if (memberIds && memberIds.length > 0) {
      for (let userId of memberIds) {
        await db.run('INSERT INTO project_members (project_id, user_id) VALUES (?, ?)', [projectId, userId]);
      }
    }
    // Also add admin as a member
    await db.run('INSERT OR IGNORE INTO project_members (project_id, user_id) VALUES (?, ?)', [projectId, req.user.id]);
    
    res.status(201).json({ id: projectId, name, description });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/projects/:id', auth, async (req, res) => {
  try {
    const db = await getDb();
    const project = await db.get('SELECT * FROM projects WHERE id = ?', [req.params.id]);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    
    const members = await db.all(`
      SELECT u.id, u.name, u.email, u.role 
      FROM users u JOIN project_members pm ON u.id = pm.user_id 
      WHERE pm.project_id = ?
    `, [project.id]);
    
    const tasks = await db.all('SELECT * FROM tasks WHERE project_id = ?', [project.id]);
    
    res.json({ ...project, members, tasks });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Task Routes ---
app.get('/api/tasks', auth, async (req, res) => {
  try {
    const db = await getDb();
    let tasks;
    if (req.user.role === 'Admin') {
      tasks = await db.all(`
        SELECT t.*, p.name as project_name, u.name as assignee_name 
        FROM tasks t 
        JOIN projects p ON t.project_id = p.id
        LEFT JOIN users u ON t.assigned_to = u.id
      `);
    } else {
      tasks = await db.all(`
        SELECT t.*, p.name as project_name, u.name as assignee_name 
        FROM tasks t 
        JOIN projects p ON t.project_id = p.id
        LEFT JOIN users u ON t.assigned_to = u.id
        WHERE t.assigned_to = ? OR t.project_id IN (SELECT project_id FROM project_members WHERE user_id = ?)
      `, [req.user.id, req.user.id]);
    }
    res.json(tasks);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tasks', auth, async (req, res) => {
  const { title, description, due_date, project_id, assigned_to } = req.body;
  try {
    const db = await getDb();
    
    const finalAssignee = req.user.role === 'Admin' ? (assigned_to || null) : req.user.id;
    
    const result = await db.run(
      'INSERT INTO tasks (title, description, status, due_date, project_id, assigned_to) VALUES (?, ?, ?, ?, ?, ?)',
      [title, description, 'Pending', due_date, project_id, finalAssignee]
    );
    res.status(201).json({ id: result.lastID, title, description, status: 'Pending', due_date, project_id, assigned_to: finalAssignee });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/tasks/:id', auth, async (req, res) => {
  const { title, description, status, due_date, assigned_to } = req.body;
  try {
    const db = await getDb();
    const task = await db.get('SELECT * FROM tasks WHERE id = ?', [req.params.id]);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    
    if (req.user.role !== 'Admin') {
      const isMember = await db.get('SELECT * FROM project_members WHERE project_id = ? AND user_id = ?', [task.project_id, req.user.id]);
      if (!isMember) return res.status(403).json({ error: 'Access denied' });
    }
    
    await db.run(
      'UPDATE tasks SET title = ?, description = ?, status = ?, due_date = ?, assigned_to = ? WHERE id = ?',
      [title || task.title, description || task.description, status || task.status, due_date || task.due_date, assigned_to !== undefined ? assigned_to : task.assigned_to, req.params.id]
    );
    res.json({ message: 'Task updated successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 5001;

initDb().then(() => {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}).catch(console.error);
