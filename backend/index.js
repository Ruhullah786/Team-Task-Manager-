const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { User, Project, Task, initDb } = require('./database');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET ;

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
  console.log("name,email,password,role",name, email, password, role)
  try {
    const existing = await User.findOne({ email });
    console.log("existing",existing)
    if (existing) return res.status(400).json({ error: 'Email already exists' });

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = new User({
      name,
      email,
      password: hashedPassword,
      role: role || 'Member'
    });
    console.log("user",user)
    const result = await user.save();
    res.status(201).json({ message: 'User created successfully', id: result._id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ error: 'Invalid email or password' });

    const validPass = await bcrypt.compare(password, user.password);
    if (!validPass) return res.status(400).json({ error: 'Invalid email or password' });

    const token = jwt.sign({ id: user._id, role: user.role }, JWT_SECRET, { expiresIn: '1d' });
    res.json({ token, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Users Routes ---
app.get('/api/users', auth, async (req, res) => {
  try {
    const users = await User.find({}, 'name email role');
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Project Routes ---
app.get('/api/projects', auth, async (req, res) => {
  try {
    const projects = await Project.find().lean();

    // Get task counts for each project
    const projectsWithTaskCount = await Promise.all(projects.map(async (p) => {
      const task_count = await Task.countDocuments({ project_id: p._id });
      return {
        ...p,
        id: p._id.toString(),
        _id: undefined,
        __v: undefined,
        task_count
      };
    }));

    res.json(projectsWithTaskCount);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/projects', auth, isAdmin, async (req, res) => {
  const { name, description, memberIds } = req.body;
  try {
    const members = memberIds || [];
    // Ensure admin is in members list
    if (!members.includes(req.user.id)) {
      members.push(req.user.id);
    }

    const project = new Project({
      name,
      description,
      created_by: req.user.id,
      members
    });
    const result = await project.save();

    res.status(201).json({ id: result._id, name, description });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/projects/:id', auth, async (req, res) => {
  try {
    const project = await Project.findById(req.params.id)
      .populate('members', 'name email role')
      .lean();

    if (!project) return res.status(404).json({ error: 'Project not found' });

    project.id = project._id.toString();
    delete project._id;
    delete project.__v;

    if (project.members) {
      project.members = project.members.map(m => ({
        ...m,
        id: m._id.toString(),
        _id: undefined
      }));
    }

    const tasks = await Task.find({ project_id: req.params.id }).lean();
    const mappedTasks = tasks.map(t => ({
      ...t,
      id: t._id.toString(),
      _id: undefined,
      __v: undefined
    }));

    res.json({ ...project, members: project.members, tasks: mappedTasks });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Task Routes ---
app.get('/api/tasks', auth, async (req, res) => {
  try {
    let tasksQuery;

    if (req.user.role === 'Admin') {
      tasksQuery = Task.find();
    } else {
      tasksQuery = Task.find({ assigned_to: req.user.id });
    }

    const tasks = await tasksQuery
      .populate('project_id', 'name')
      .populate('assigned_to', 'name')
      .lean();

    const mappedTasks = tasks.map(t => ({
      ...t,
      id: t._id.toString(),
      _id: undefined,
      __v: undefined,
      project_name: t.project_id?.name,
      project_id: t.project_id?._id?.toString() || t.project_id,
      assignee_name: t.assigned_to?.name,
      assigned_to: t.assigned_to?._id?.toString() || t.assigned_to
    }));

    res.json(mappedTasks);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tasks', auth, isAdmin, async (req, res) => {
  const { title, description, due_date, project_id, assigned_to } = req.body;
  try {
    const finalAssignee = req.user.role === 'Admin' ? (assigned_to || null) : req.user.id;

    const task = new Task({
      title,
      description,
      status: 'Pending',
      due_date,
      project_id,
      assigned_to: finalAssignee
    });

    const result = await task.save();
    res.status(201).json({
      id: result._id,
      title,
      description,
      status: 'Pending',
      due_date,
      project_id,
      assigned_to: finalAssignee
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/tasks/:id', auth, async (req, res) => {
  const { title, description, status, due_date, assigned_to } = req.body;
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    if (req.user.role !== 'Admin') {
      // Members can only update their assigned tasks' status
      if (task.assigned_to.toString() !== req.user.id) {
        return res.status(403).json({ error: 'Access denied. You can only update tasks assigned to you.' });
      }
      if (status !== undefined) task.status = status;
    } else {
      // Admin can update anything
      if (title !== undefined) task.title = title;
      if (description !== undefined) task.description = description;
      if (status !== undefined) task.status = status;
      if (due_date !== undefined) task.due_date = due_date;
      if (assigned_to !== undefined) task.assigned_to = assigned_to;
    }

    await task.save();
    res.json({ message: 'Task updated successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/tasks/:id', auth, isAdmin, async (req, res) => {
  try {
    const task = await Task.findByIdAndDelete(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({ message: 'Task deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT ;

initDb().then(() => {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}).catch(console.error);
