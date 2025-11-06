#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Get the project tracker root directory (parent of scripts folder)
const PROJECT_ROOT = path.resolve(__dirname, '..');
const STANDUPS_PATH = path.join(PROJECT_ROOT, 'standups');

// Status folders to scan
const STATUS_FOLDERS = {
  'backlog': 'backlog',
  'todo': 'todo',
  'in-progress': 'in-progress',
  'review': 'review',
  'done': 'done',
  'archive': 'archive'
};

// Get yesterday's date
function getYesterday() {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(0, 0, 0, 0);
  return yesterday;
}

// Get today's date
function getToday() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

// Format date as YYYY-MM-DD
function formatDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Parse date string
function parseDate(dateString) {
  if (!dateString || dateString === 'YYYY-MM-DD') return null;
  const date = new Date(dateString);
  return isNaN(date.getTime()) ? null : date;
}

// Check if date is yesterday
function isYesterday(date, yesterday) {
  if (!date) return false;
  return date.getTime() === yesterday.getTime();
}

// Check if date is today
function isToday(date, today) {
  if (!date) return false;
  return date.getTime() === today.getTime();
}

// Check if task is blocked
function isBlocked(task) {
  if (!task.tags || !Array.isArray(task.tags)) return false;
  return task.tags.some(tag => tag.toLowerCase() === 'blocked');
}

// Check if date is overdue
function isOverdue(dueDate) {
  if (!dueDate) return false;
  const due = new Date(dueDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return due < today && !isNaN(due.getTime());
}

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

// Extract completion date from comments
function extractCompletionDate(bodyContent) {
  // Look for status change comments indicating move to done
  const statusChangeRegex = /###\s*(\d{4}-\d{2}-\d{2})\s*-\s*System\s*\n.*Status changed from.*to\s*`done`/gi;
  const matches = [...bodyContent.matchAll(statusChangeRegex)];
  
  if (matches.length > 0) {
    const completionDates = matches.map(m => parseDate(m[1])).filter(d => d !== null);
    if (completionDates.length > 0) {
      return completionDates.sort((a, b) => b - a)[0]; // Most recent
    }
  }
  
  return null;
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
          createdDate: parseDate(frontmatter.created_date),
          dueDate: frontmatter.due_date || '',
          tags: frontmatter.tags || [],
          status: frontmatter.status || status,
          filename: file,
          folder: folder,
          bodyContent: parsed.bodyContent
        };
        
        // Extract completion date
        task.completionDate = extractCompletionDate(parsed.bodyContent);
        
        // Check if blocked
        task.isBlocked = isBlocked(task);
        
        // Check if overdue
        task.isOverdue = isOverdue(task.dueDate);
        
        tasks.push(task);
      } catch (error) {
        console.warn(`Warning: Could not parse ${filePath}: ${error.message}`);
      }
    }
  }
  
  return tasks;
}

// Get all team members from tasks
function getTeamMembers(tasks) {
  const members = new Set();
  tasks.forEach(task => {
    if (task.assignee && task.assignee !== 'Unassigned' && task.assignee.trim() !== '') {
      members.add(task.assignee);
    }
  });
  return Array.from(members).sort();
}

// Generate standup report
function generateStandupReport(tasks, yesterday, today) {
  const standupDate = formatDate(today);
  const yesterdayStr = formatDate(yesterday);
  
  const teamMembers = getTeamMembers(tasks);
  
  // Organize tasks by assignee
  const tasksByMember = {};
  teamMembers.forEach(member => {
    tasksByMember[member] = {
      completedYesterday: [],
      inProgressToday: [],
      blocked: []
    };
  });
  
  // Also track unassigned tasks
  tasksByMember['Unassigned'] = {
    completedYesterday: [],
    inProgressToday: [],
    blocked: []
  };
  
  // Categorize tasks
  tasks.forEach(task => {
    const assignee = task.assignee || 'Unassigned';
    
    // Completed yesterday
    if (task.status === 'done' && task.completionDate && isYesterday(task.completionDate, yesterday)) {
      if (!tasksByMember[assignee]) {
        tasksByMember[assignee] = { completedYesterday: [], inProgressToday: [], blocked: [] };
      }
      tasksByMember[assignee].completedYesterday.push(task);
    }
    
    // In progress today
    if (task.status === 'in-progress') {
      if (!tasksByMember[assignee]) {
        tasksByMember[assignee] = { completedYesterday: [], inProgressToday: [], blocked: [] };
      }
      tasksByMember[assignee].inProgressToday.push(task);
    }
    
    // Blocked items
    if (task.isBlocked && !['done', 'archive'].includes(task.status)) {
      if (!tasksByMember[assignee]) {
        tasksByMember[assignee] = { completedYesterday: [], inProgressToday: [], blocked: [] };
      }
      tasksByMember[assignee].blocked.push(task);
    }
  });
  
  // Identify risks and dependencies
  const risks = [];
  const overdueTasks = tasks.filter(t => t.isOverdue && !['done', 'archive'].includes(t.status));
  const highPriorityActive = tasks.filter(t => 
    t.priority === 'high' && !['done', 'archive'].includes(t.status) && !t.isBlocked
  );
  
  if (overdueTasks.length > 0) {
    risks.push({
      type: 'Overdue Tasks',
      items: overdueTasks,
      severity: 'high'
    });
  }
  
  if (highPriorityActive.length > 0) {
    risks.push({
      type: 'High Priority Active Tasks',
      items: highPriorityActive,
      severity: 'medium'
    });
  }
  
  // Build markdown report
  let md = `# Daily Standup - ${standupDate}\n\n`;
  md += `**Date:** ${standupDate}\n`;
  md += `**Standup Period:** Yesterday (${yesterdayStr}) → Today (${standupDate})\n\n`;
  
  // Team member sections
  md += `## Team Updates\n\n`;
  
  for (const member of teamMembers) {
    const memberTasks = tasksByMember[member];
    const hasUpdates = memberTasks.completedYesterday.length > 0 || 
                       memberTasks.inProgressToday.length > 0 || 
                       memberTasks.blocked.length > 0;
    
    if (!hasUpdates) continue;
    
    md += `### ${member}\n\n`;
    
    // Completed yesterday
    if (memberTasks.completedYesterday.length > 0) {
      md += `**✅ Completed Yesterday (${memberTasks.completedYesterday.length}):**\n`;
      for (const task of memberTasks.completedYesterday) {
        md += `- [${task.id}] ${task.title}`;
        if (task.priority === 'high') md += ` 🔥`;
        md += `\n`;
      }
      md += `\n`;
    }
    
    // In progress today
    if (memberTasks.inProgressToday.length > 0) {
      md += `**⚙️ In Progress Today (${memberTasks.inProgressToday.length}):**\n`;
      for (const task of memberTasks.inProgressToday) {
        md += `- [${task.id}] ${task.title}`;
        if (task.priority === 'high') md += ` 🔥`;
        if (task.isOverdue) md += ` ⚠️`;
        if (task.dueDate) md += ` (Due: ${task.dueDate})`;
        md += `\n`;
      }
      md += `\n`;
    }
    
    // Blocked items
    if (memberTasks.blocked.length > 0) {
      md += `**🚫 Blocked (${memberTasks.blocked.length}):**\n`;
      for (const task of memberTasks.blocked) {
        md += `- [${task.id}] ${task.title}`;
        if (task.priority === 'high') md += ` 🔥`;
        md += ` - ${task.status}\n`;
      }
      md += `\n`;
    }
    
    md += `---\n\n`;
  }
  
  // Risks and dependencies
  if (risks.length > 0 || overdueTasks.length > 0) {
    md += `## ⚠️ Risks & Dependencies\n\n`;
    
    if (overdueTasks.length > 0) {
      md += `### Overdue Tasks (${overdueTasks.length})\n\n`;
      md += `| Task ID | Title | Assignee | Due Date | Status |\n`;
      md += `|---------|-------|----------|----------|--------|\n`;
      for (const task of overdueTasks) {
        md += `| ${task.id} | ${task.title} | ${task.assignee || 'Unassigned'} | ${task.dueDate || 'N/A'} | ${task.status} |\n`;
      }
      md += `\n`;
    }
    
    if (highPriorityActive.length > 0) {
      md += `### High Priority Active Tasks (${highPriorityActive.length})\n\n`;
      md += `| Task ID | Title | Assignee | Status | Due Date |\n`;
      md += `|---------|-------|----------|--------|----------|\n`;
      for (const task of highPriorityActive) {
        md += `| ${task.id} | ${task.title} | ${task.assignee || 'Unassigned'} | ${task.status} | ${task.dueDate || 'N/A'} |\n`;
      }
      md += `\n`;
    }
    
    // Blocked tasks summary
    const allBlocked = tasks.filter(t => t.isBlocked && !['done', 'archive'].includes(t.status));
    if (allBlocked.length > 0) {
      md += `### Blocked Tasks Summary (${allBlocked.length})\n\n`;
      md += `| Task ID | Title | Assignee | Status |\n`;
      md += `|---------|-------|----------|--------|\n`;
      for (const task of allBlocked) {
        md += `| ${task.id} | ${task.title} | ${task.assignee || 'Unassigned'} | ${task.status} |\n`;
      }
      md += `\n`;
    }
  }
  
  // Summary statistics
  md += `## Summary Statistics\n\n`;
  md += `| Metric | Count |\n`;
  md += `|--------|-------|\n`;
  
  let totalCompletedYesterday = 0;
  let totalInProgressToday = 0;
  let totalBlocked = 0;
  
  Object.values(tasksByMember).forEach(memberTasks => {
    totalCompletedYesterday += memberTasks.completedYesterday.length;
    totalInProgressToday += memberTasks.inProgressToday.length;
    totalBlocked += memberTasks.blocked.length;
  });
  
  md += `| Completed Yesterday | ${totalCompletedYesterday} |\n`;
  md += `| In Progress Today | ${totalInProgressToday} |\n`;
  md += `| Blocked Tasks | ${totalBlocked} |\n`;
  md += `| Overdue Tasks | ${overdueTasks.length} |\n`;
  md += `| High Priority Active | ${highPriorityActive.length} |\n`;
  md += `\n`;
  
  md += `---\n\n`;
  md += `*Generated on ${new Date().toLocaleString()}*\n`;
  
  return md;
}

// Main function
function generateStandup() {
  try {
    const today = getToday();
    const yesterday = getYesterday();
    const standupDate = formatDate(today);
    
    console.log('Daily Standup Report Generator');
    console.log('==============================\n');
    console.log(`Standup Date: ${standupDate}`);
    console.log(`Looking for tasks completed: ${formatDate(yesterday)}`);
    console.log(`Looking for tasks in progress: ${formatDate(today)}\n`);
    
    // Ensure standups directory exists
    if (!fs.existsSync(STANDUPS_PATH)) {
      fs.mkdirSync(STANDUPS_PATH, { recursive: true });
      console.log('Created standups directory.\n');
    }
    
    console.log('Scanning task files...');
    const tasks = scanAllTasks();
    
    console.log(`Found ${tasks.length} total tasks`);
    console.log('Generating standup report...\n');
    
    const report = generateStandupReport(tasks, yesterday, today);
    
    // Generate filename
    const reportFilename = `${standupDate}.md`;
    const reportPath = path.join(STANDUPS_PATH, reportFilename);
    
    fs.writeFileSync(reportPath, report, 'utf8');
    
    console.log(`✅ Standup report generated successfully!`);
    console.log(`   Location: ${reportPath}`);
    console.log(`   Date: ${standupDate}\n`);
    
  } catch (error) {
    console.error('Error generating standup report:', error.message);
    if (error.stack) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Run the script
generateStandup();

