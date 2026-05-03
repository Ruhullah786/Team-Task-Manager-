const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['Admin', 'Member'], default: 'Member' }
}, { timestamps: true });

const projectSchema = new mongoose.Schema({
  name: { type: String, required: true },
  description: { type: String },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }]
}, { timestamps: true });

const taskSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String },
  status: { type: String, enum: ['Pending', 'In Progress', 'Completed', 'On Hold'], default: 'Pending' },
  due_date: { type: String },
  project_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  assigned_to: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

// To make our JSON output from Mongoose match the previous SQLite 'id' instead of '_id',
// we can use a plugin or transform the output. 
// A simple way is to define a toJSON transform for each schema.
const transformId = (doc, ret) => {
  ret.id = ret._id.toString();
  delete ret._id;
  delete ret.__v;
  return ret;
};

userSchema.set('toJSON', { transform: transformId });
projectSchema.set('toJSON', { transform: transformId });
taskSchema.set('toJSON', { transform: transformId });

const User = mongoose.model('User', userSchema);
const Project = mongoose.model('Project', projectSchema);
const Task = mongoose.model('Task', taskSchema);

async function initDb() {
  try {
    const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/team_task_manager';
    await mongoose.connect(mongoUri);
    console.log('Connected to MongoDB');

    // Create default admin if not exists
    const admin = await User.findOne({ email: 'admin@example.com' });
    if (!admin) {
      const hashedPassword = await bcrypt.hash('admin123', 10);
      await User.create({
        name: 'Admin User',
        email: 'admin@example.com',
        password: hashedPassword,
        role: 'Admin'
      });
      console.log('Default admin user created');
    }
  } catch (error) {
    console.error('MongoDB connection error:', error);
  }
}

module.exports = { User, Project, Task, initDb };
