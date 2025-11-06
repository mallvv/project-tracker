#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Get the project tracker root directory (parent of scripts folder)
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DASHBOARD_PATH = path.join(PROJECT_ROOT, 'dashboard.md');

// Status folders to scan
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
  
  return frontmatter;
}

// Check if date is overdue
function isOverdue(dueDate) {
  if (!dueDate || dueDate === 'YYYY-MM-DD') return false;
  
  const due = new Date(dueDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  return due < today && !isNaN(due.getTime());
}

// Check if task is blocked
function isBlocked(tags) {
  if (!tags || !Array.isArray(tags)) return false;
  return tags.some(tag => tag.toLowerCase() === 'blocked');
}

// Get current timestamp
function getCurrentTimestamp() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day} ${hours}:${minutes}`;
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
        const frontmatter = parseFrontmatter(content);
        
        if (!frontmatter || !frontmatter.id) continue;
        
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
          folder: folder
        };
        
        task.isOverdue = isOverdue(task.dueDate);
        task.isBlocked = isBlocked(task.tags);
        
        tasks.push(task);
      } catch (error) {
        console.warn(`Warning: Could not parse ${filePath}: ${error.message}`);
      }
    }
  }
  
  return tasks;
}

// Generate markdown dashboard
function generateDashboard(tasks) {
  const timestamp = getCurrentTimestamp();
  
  // Calculate metrics
  const totalTasks = tasks.length;
  const activeTasks = tasks.filter(t => !['done', 'archive'].includes(t.status)).length;
  const overdueCount = tasks.filter(t => t.isOverdue).length;
  const blockedCount = tasks.filter(t => t.isBlocked).length;
  const highPriorityCount = tasks.filter(t => t.priority === 'high' && !['done', 'archive'].includes(t.status)).length;
  
  // Count by status
  const statusCounts = {};
  for (const [status] of Object.entries(STATUS_FOLDERS)) {
    statusCounts[status] = tasks.filter(t => t.status === status).length;
  }
  
  // Count by assignee
  const assigneeCounts = {};
  tasks.forEach(task => {
    const assignee = task.assignee || 'Unassigned';
    if (!assigneeCounts[assignee]) {
      assigneeCounts[assignee] = 0;
    }
    assigneeCounts[assignee]++;
  });
  
  // Get overdue tasks
  const overdueTasks = tasks
    .filter(t => t.isOverdue && !['done', 'archive'].includes(t.status))
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
  
  // Get high priority tasks
  const highPriorityTasks = tasks
    .filter(t => t.priority === 'high' && !['done', 'archive'].includes(t.status))
    .sort((a, b) => {
      // Sort by status priority (in-progress > review > todo > backlog)
      const statusOrder = { 'in-progress': 0, 'review': 1, 'todo': 2, 'backlog': 3 };
      const aOrder = statusOrder[a.status] || 4;
      const bOrder = statusOrder[b.status] || 4;
      return aOrder - bOrder;
    });
  
  // Build markdown
  let md = `# Project Dashboard\n\n`;
  md += `*Last updated: ${timestamp}*\n\n`;
  
  // Summary metrics
  md += `## Summary Metrics\n\n`;
  md += `| Metric | Count |\n`;
  md += `|--------|-------|\n`;
  md += `| **Total Tasks** | ${totalTasks} |\n`;
  md += `| **Active Tasks** | ${activeTasks} |\n`;
  md += `| **Overdue Tasks** | ${overdueCount > 0 ? `⚠️ ${overdueCount}` : overdueCount} |\n`;
  md += `| **Blocked Tasks** | ${blockedCount > 0 ? `🚫 ${blockedCount}` : blockedCount} |\n`;
  md += `| **High Priority** | ${highPriorityCount > 0 ? `🔥 ${highPriorityCount}` : highPriorityCount} |\n`;
  md += `\n`;
  
  // Tasks per status
  md += `## Tasks by Status\n\n`;
  md += `| Status | Count |\n`;
  md += `|--------|-------|\n`;
  for (const [status, count] of Object.entries(statusCounts)) {
    const emoji = {
      'backlog': '📋',
      'todo': '📝',
      'in-progress': '⚙️',
      'review': '👀',
      'done': '✅',
      'archive': '📦'
    }[status] || '•';
    md += `| ${emoji} ${status} | ${count} |\n`;
  }
  md += `\n`;
  
  // Tasks per assignee
  md += `## Tasks by Assignee\n\n`;
  md += `| Assignee | Count |\n`;
  md += `|----------|-------|\n`;
  const sortedAssignees = Object.entries(assigneeCounts)
    .sort((a, b) => b[1] - a[1]);
  for (const [assignee, count] of sortedAssignees) {
    md += `| ${assignee} | ${count} |\n`;
  }
  md += `\n`;
  
  // Overdue tasks
  md += `## ⚠️ Overdue Tasks\n\n`;
  if (overdueTasks.length === 0) {
    md += `*No overdue tasks. Great job! 🎉*\n\n`;
  } else {
    md += `| Task ID | Title | Assignee | Due Date | Status |\n`;
    md += `|---------|-------|----------|----------|--------|\n`;
    for (const task of overdueTasks) {
      const daysOverdue = Math.floor((new Date() - new Date(task.dueDate)) / (1000 * 60 * 60 * 24));
      md += `| ${task.id} | ${task.title} | ${task.assignee || 'Unassigned'} | ${task.dueDate} (${daysOverdue}d) | ${task.status} |\n`;
    }
    md += `\n`;
  }
  
  // High priority tasks
  md += `## 🔥 High Priority Tasks\n\n`;
  if (highPriorityTasks.length === 0) {
    md += `*No high priority tasks.*\n\n`;
  } else {
    md += `| Task ID | Title | Assignee | Status | Due Date |\n`;
    md += `|---------|-------|----------|--------|----------|\n`;
    for (const task of highPriorityTasks) {
      const overdue = task.isOverdue ? ' ⚠️' : '';
      md += `| ${task.id} | ${task.title} | ${task.assignee || 'Unassigned'} | ${task.status} | ${task.dueDate || 'N/A'}${overdue} |\n`;
    }
    md += `\n`;
  }
  
  // Blocked tasks
  if (blockedCount > 0) {
    md += `## 🚫 Blocked Tasks\n\n`;
    const blockedTasks = tasks.filter(t => t.isBlocked && !['done', 'archive'].includes(t.status));
    md += `| Task ID | Title | Assignee | Status |\n`;
    md += `|---------|-------|----------|--------|\n`;
    for (const task of blockedTasks) {
      md += `| ${task.id} | ${task.title} | ${task.assignee || 'Unassigned'} | ${task.status} |\n`;
    }
    md += `\n`;
  }
  
  return md;
}

// Main function
function generateDashboardFile() {
  try {
    console.log('Scanning task files...');
    const tasks = scanAllTasks();
    
    console.log(`Found ${tasks.length} tasks`);
    console.log('Generating dashboard...');
    
    const dashboard = generateDashboard(tasks);
    
    fs.writeFileSync(DASHBOARD_PATH, dashboard, 'utf8');
    
    console.log(`\n✅ Dashboard generated successfully!`);
    console.log(`   Location: ${DASHBOARD_PATH}`);
    console.log(`   Total tasks: ${tasks.length}`);
    console.log(`   Overdue tasks: ${tasks.filter(t => t.isOverdue && !['done', 'archive'].includes(t.status)).length}`);
    console.log(`   High priority tasks: ${tasks.filter(t => t.priority === 'high' && !['done', 'archive'].includes(t.status)).length}\n`);
    
  } catch (error) {
    console.error('Error generating dashboard:', error.message);
    if (error.stack) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Run the script
generateDashboardFile();

