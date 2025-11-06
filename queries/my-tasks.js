#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Get the project tracker root directory (parent of queries folder)
const PROJECT_ROOT = path.resolve(__dirname, '..');

// Status folders to search
const STATUS_FOLDERS = {
  'backlog': 'backlog',
  'todo': 'todo',
  'in-progress': 'in-progress',
  'review': 'review',
  'done': 'done',
  'archive': 'archive'
};

// Parse YAML frontmatter from markdown
function parseFrontmatter(content) {
  const frontmatterRegex = /^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/;
  const match = content.match(frontmatterRegex);
  
  if (!match) {
    return null;
  }
  
  const frontmatterText = match[1];
  const bodyContent = match[2];
  const frontmatter = {};
  const lines = frontmatterText.split('\n');
  
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    
    const colonIndex = trimmed.indexOf(':');
    if (colonIndex === -1) continue;
    
    const key = trimmed.substring(0, colonIndex).trim();
    let value = trimmed.substring(colonIndex + 1).trim();
    
    // Remove inline comments
    const commentIndex = value.indexOf('#');
    if (commentIndex !== -1) {
      value = value.substring(0, commentIndex).trim();
    }
    
    // Remove quotes if present
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    
    // Handle arrays (for tags)
    if (value.startsWith('[') && value.endsWith(']')) {
      const arrayContent = value.slice(1, -1).trim();
      frontmatter[key] = arrayContent ? 
        arrayContent.split(',').map(v => v.trim().replace(/^["']|["']$/g, '')) : [];
    } else {
      frontmatter[key] = value;
    }
  }
  
  return { frontmatter, bodyContent };
}

// Parse date string
function parseDate(dateString) {
  if (!dateString || dateString === 'YYYY-MM-DD') return null;
  const date = new Date(dateString);
  return isNaN(date.getTime()) ? null : date;
}

// Check if date is overdue
function isOverdue(dueDate) {
  if (!dueDate) return false;
  const due = new Date(dueDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return due < today && !isNaN(due.getTime());
}

// Format date as YYYY-MM-DD
function formatDate(date) {
  if (!date) return 'N/A';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Calculate days until due (or overdue)
function daysUntilDue(dueDate) {
  if (!dueDate) return null;
  const due = new Date(dueDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffTime = due - today;
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  return diffDays;
}

// Scan all status folders and collect task data
function scanAllTasks() {
  const tasks = [];
  
  for (const [status, folder] of Object.entries(STATUS_FOLDERS)) {
    const folderPath = path.join(PROJECT_ROOT, folder);
    
    if (!fs.existsSync(folderPath)) {
      continue;
    }
    
    const files = fs.readdirSync(folderPath);
    
    for (const file of files) {
      if (!file.endsWith('.md')) continue;
      
      const filePath = path.join(folderPath, file);
      
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        const parsed = parseFrontmatter(content);
        
        if (!parsed || !parsed.frontmatter.id) continue;
        
        const frontmatter = parsed.frontmatter;
        const task = {
          id: frontmatter.id,
          title: frontmatter.title || 'Untitled',
          type: frontmatter.type || 'unknown',
          priority: frontmatter.priority || 'low',
          assignee: frontmatter.assignee || 'Unassigned',
          createdDate: frontmatter.created_date || '',
          dueDate: frontmatter.due_date || '',
          tags: frontmatter.tags || [],
          status: frontmatter.status || status,
          filename: file,
          folder: folder,
          filePath: filePath
        };
        
        // Parse dates
        task.dueDateParsed = parseDate(task.dueDate);
        task.isOverdue = isOverdue(task.dueDate);
        task.daysUntilDue = daysUntilDue(task.dueDate);
        
        tasks.push(task);
      } catch (error) {
        console.warn(`Warning: Could not parse ${filePath}: ${error.message}`);
      }
    }
  }
  
  return tasks;
}

// Find tasks assigned to a user
function findUserTasks(tasks, userIdentifier) {
  const userLower = userIdentifier.toLowerCase();
  
  return tasks.filter(task => {
    const assignee = (task.assignee || '').toLowerCase();
    // Match exact email or partial name/email
    return assignee.includes(userLower) || assignee === userLower;
  });
}

// Group tasks by status
function groupByStatus(tasks) {
  const grouped = {};
  
  for (const [status] of Object.entries(STATUS_FOLDERS)) {
    grouped[status] = [];
  }
  
  tasks.forEach(task => {
    const status = task.status || 'backlog';
    if (!grouped[status]) {
      grouped[status] = [];
    }
    grouped[status].push(task);
  });
  
  // Sort tasks within each status by priority and due date
  Object.keys(grouped).forEach(status => {
    grouped[status].sort((a, b) => {
      // First sort by overdue status
      if (a.isOverdue && !b.isOverdue) return -1;
      if (!a.isOverdue && b.isOverdue) return 1;
      
      // Then by priority
      const priorityOrder = { 'high': 0, 'medium': 1, 'low': 2 };
      const aPriority = priorityOrder[a.priority.toLowerCase()] || 3;
      const bPriority = priorityOrder[b.priority.toLowerCase()] || 3;
      if (aPriority !== bPriority) return aPriority - bPriority;
      
      // Then by due date (earliest first)
      if (a.dueDateParsed && b.dueDateParsed) {
        return a.dueDateParsed - b.dueDateParsed;
      }
      if (a.dueDateParsed) return -1;
      if (b.dueDateParsed) return 1;
      
      return 0;
    });
  });
  
  return grouped;
}

// Format task list for display
function formatTaskList(tasks, status) {
  if (tasks.length === 0) {
    return `  No tasks in ${status}\n`;
  }
  
  let output = '';
  
  for (const task of tasks) {
    const overdueMarker = task.isOverdue ? ' ⚠️ OVERDUE' : '';
    const daysText = task.daysUntilDue !== null ? 
      (task.isOverdue ? ` (${Math.abs(task.daysUntilDue)} days overdue)` : 
       task.daysUntilDue === 0 ? ' (due today)' : 
       ` (${task.daysUntilDue} days remaining)`) : '';
    
    const priorityEmoji = {
      'high': '🔥',
      'medium': '⚡',
      'low': '📌'
    }[task.priority.toLowerCase()] || '•';
    
    output += `  ${priorityEmoji} [${task.id}] ${task.title}${overdueMarker}\n`;
    output += `     Priority: ${task.priority} | Due: ${task.dueDate || 'N/A'}${daysText}\n`;
    if (task.tags && task.tags.length > 0) {
      output += `     Tags: ${task.tags.join(', ')}\n`;
    }
    output += `     Location: ${task.folder}/${task.filename}\n`;
    output += `\n`;
  }
  
  return output;
}

// Generate summary output
function generateOutput(userTasks, userIdentifier, groupedTasks) {
  const totalTasks = userTasks.length;
  const overdueCount = userTasks.filter(t => t.isOverdue && !['done', 'archive'].includes(t.status)).length;
  const activeCount = userTasks.filter(t => !['done', 'archive'].includes(t.status)).length;
  
  const statusEmojis = {
    'backlog': '📋',
    'todo': '📝',
    'in-progress': '⚙️',
    'review': '👀',
    'done': '✅',
    'archive': '📦'
  };
  
  let output = `\n`;
  output += `═══════════════════════════════════════════════════════════════════════════════\n`;
  output += `  My Tasks: ${userIdentifier}\n`;
  output += `═══════════════════════════════════════════════════════════════════════════════\n\n`;
  
  output += `Summary:\n`;
  output += `  Total Tasks: ${totalTasks}\n`;
  output += `  Active Tasks: ${activeCount}\n`;
  if (overdueCount > 0) {
    output += `  ⚠️  Overdue Tasks: ${overdueCount}\n`;
  }
  output += `\n`;
  
  // Display tasks grouped by status
  for (const [status, statusTasks] of Object.entries(groupedTasks)) {
    // Skip empty statuses
    if (statusTasks.length === 0) continue;
    
    const emoji = statusEmojis[status] || '•';
    output += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
    output += `${emoji} ${status.toUpperCase()} (${statusTasks.length} task${statusTasks.length !== 1 ? 's' : ''})\n`;
    output += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
    
    output += formatTaskList(statusTasks, status);
  }
  
  // Highlight overdue tasks summary
  const overdueTasks = userTasks.filter(t => t.isOverdue && !['done', 'archive'].includes(t.status));
  if (overdueTasks.length > 0) {
    output += `\n`;
    output += `⚠️  OVERDUE TASKS SUMMARY:\n`;
    output += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
    for (const task of overdueTasks) {
      const daysOverdue = Math.abs(task.daysUntilDue);
      output += `  [${task.id}] ${task.title}\n`;
      output += `     Status: ${task.status} | Due: ${task.dueDate} (${daysOverdue} day${daysOverdue !== 1 ? 's' : ''} overdue)\n`;
      output += `     Priority: ${task.priority}\n`;
      output += `\n`;
    }
  }
  
  output += `═══════════════════════════════════════════════════════════════════════════════\n`;
  
  return output;
}

// Main function
function myTasksMain() {
  try {
    const args = process.argv.slice(2);
    
    if (args.length === 0) {
      console.error('Usage: node my-tasks.js <user-email-or-name>');
      console.error('Example: node my-tasks.js john.doe@example.com');
      console.error('Example: node my-tasks.js john');
      process.exit(1);
    }
    
    const userIdentifier = args[0].trim();
    
    console.log(`Searching for tasks assigned to: ${userIdentifier}...`);
    console.log('Scanning task files...');
    
    const allTasks = scanAllTasks();
    console.log(`Found ${allTasks.length} total tasks`);
    
    const userTasks = findUserTasks(allTasks, userIdentifier);
    
    if (userTasks.length === 0) {
      console.log(`\nNo tasks found assigned to "${userIdentifier}"\n`);
      process.exit(0);
    }
    
    console.log(`Found ${userTasks.length} task(s) assigned to ${userIdentifier}`);
    console.log('Grouping by status...\n');
    
    const groupedTasks = groupByStatus(userTasks);
    
    const output = generateOutput(userTasks, userIdentifier, groupedTasks);
    console.log(output);
    
  } catch (error) {
    console.error('Error finding tasks:', error.message);
    if (error.stack) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Run the script
myTasksMain();

