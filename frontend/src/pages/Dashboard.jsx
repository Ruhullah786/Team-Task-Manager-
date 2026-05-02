import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { CheckCircle, Clock, AlertTriangle, ListTodo } from 'lucide-react';

const Dashboard = () => {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchTasks();
  }, []);

  const fetchTasks = async () => {
    try {
      const res = await axios.get('http://localhost:5001/api/tasks');
      setTasks(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div>Loading...</div>;

  const pending = tasks.filter(t => t.status === 'Pending').length;
  const inProgress = tasks.filter(t => t.status === 'In Progress').length;
  const completed = tasks.filter(t => t.status === 'Completed').length;
  
  const today = new Date().toISOString().split('T')[0];
  const overdue = tasks.filter(t => t.status !== 'Completed' && t.due_date && t.due_date < today).length;

  return (
    <div>
      <div className="header">
        <h1>Dashboard</h1>
      </div>
      
      <div className="grid grid-cols-4" style={{ marginBottom: '2rem' }}>
        <div className="glass-panel stat-card">
          <ListTodo className="stat-icon" />
          <div>
            <div style={{ fontSize: '2rem', fontWeight: 'bold' }}>{tasks.length}</div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>Total Tasks</div>
          </div>
        </div>
        <div className="glass-panel stat-card">
          <Clock className="stat-icon" style={{ color: 'var(--warning)', background: 'rgba(245, 158, 11, 0.1)' }} />
          <div>
            <div style={{ fontSize: '2rem', fontWeight: 'bold' }}>{inProgress + pending}</div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>Active Tasks</div>
          </div>
        </div>
        <div className="glass-panel stat-card">
          <CheckCircle className="stat-icon" style={{ color: 'var(--success)', background: 'rgba(16, 185, 129, 0.1)' }} />
          <div>
            <div style={{ fontSize: '2rem', fontWeight: 'bold' }}>{completed}</div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>Completed</div>
          </div>
        </div>
        <div className="glass-panel stat-card">
          <AlertTriangle className="stat-icon" style={{ color: 'var(--danger)', background: 'rgba(239, 68, 68, 0.1)' }} />
          <div>
            <div style={{ fontSize: '2rem', fontWeight: 'bold' }}>{overdue}</div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>Overdue Tasks</div>
          </div>
        </div>
      </div>

      <div className="glass-panel" style={{ padding: '1.5rem' }}>
        <h2 style={{ marginBottom: '1.5rem' }}>Recent Tasks</h2>
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Task Title</th>
                <th>Project</th>
                <th>Assigned</th>
                <th>Due Date</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {tasks.slice(0, 5).map(task => (
                <tr key={task.id}>
                  <td style={{ fontWeight: 500 }}>{task.title}</td>
                  <td style={{ color: 'var(--text-muted)' }}>{task.project_name}</td>
                  <td>{task.assignee_name || 'Unassigned'}</td>
                  <td>{task.due_date || '-'}</td>
                  <td>
                    <span className={`badge badge-${task.status.toLowerCase().replace(' ', '-')}`}>
                      {task.status}
                    </span>
                  </td>
                </tr>
              ))}
              {tasks.length === 0 && (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                    No tasks found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
