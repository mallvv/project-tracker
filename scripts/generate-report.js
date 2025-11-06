#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Get the project tracker root directory (parent of scripts folder)
const PROJECT_ROOT = path.resolve(__dirname, '..');
const REPORTS_PATH = path.join(PROJECT_ROOT, 'reports');

// Status folders to scan
const STATUS_FOLDERS = {
  'backlog': 'backlog',
  'todo': 'todo',
  'in-progress': 'in-progress',
  'review': 'review',
  'done': 'done',
  'archive': 'archive'
};

// Get start and end of current week (Monday to Sunday)
function getWeekRange() {
  const now = new Date();
  const day = now.getDay();
  const diff = now.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is Sunday
  const monday = new Date(now.setDate(diff));
  monday.setHours(0, 0, 0, 0);
  
  const sunday = new Date(monday);
  sunday.setDate(sunday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);
  
  return { start: monday, end: sunday };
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

// Check if date is within week range
function isInWeek(date, weekStart, weekEnd) {
  if (!date) return false;
  return date >= weekStart && date <= weekEnd;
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
function extractCompletionDate(bodyContent, taskStatus) {
  if (taskStatus !== 'done') return null;
  
  // Look for status change comments indicating move to done
  const statusChangeRegex = /###\s*(\d{4}-\d{2}-\d{2})\s*-\s*System\s*\n.*Status changed from.*to\s*`done`/gi;
  const matches = [...bodyContent.matchAll(statusChangeRegex)];
  
  if (matches.length > 0) {
    // Get the most recent status change to done
    const completionDates = matches.map(m => parseDate(m[1])).filter(d => d !== null);
    if (completionDates.length > 0) {
      return completionDates.sort((a, b) => b - a)[0]; // Most recent
    }
  }
  
  return null;
}

// Scan all status folders and collect task data
function scanAllTasks(weekStart, weekEnd) {
  const tasks = [];
  const allTasks = [];
  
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
          dueDate: parseDate(frontmatter.due_date),
          tags: frontmatter.tags || [],
          status: frontmatter.status || status,
          filename: file,
          folder: folder,
          bodyContent: parsed.bodyContent
        };
        
        // Extract completion date from comments
        task.completionDate = extractCompletionDate(parsed.bodyContent, task.status);
        
        allTasks.push(task);
        
        // Check if created this week
        if (isInWeek(task.createdDate, weekStart, weekEnd)) {
          task.isNewThisWeek = true;
        }
        
        // Check if completed this week
        if (task.completionDate && isInWeek(task.completionDate, weekStart, weekEnd)) {
          task.isCompletedThisWeek = true;
        }
        
        tasks.push(task);
      } catch (error) {
        console.warn(`Warning: Could not parse ${filePath}: ${error.message}`);
      }
    }
  }
  
  return { tasks, allTasks };
}

// Calculate velocity (tasks completed per day average)
function calculateVelocity(allTasks, weekStart, weekEnd) {
  // Get all tasks completed in the last 30 days for velocity calculation
  const thirtyDaysAgo = new Date(weekEnd);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  
  const completedTasks = allTasks.filter(t => 
    t.completionDate && t.completionDate >= thirtyDaysAgo && t.completionDate <= weekEnd
  );
  
  if (completedTasks.length === 0) {
    return { average: 0, total: 0, days: 0 };
  }
  
  const days = Math.max(1, Math.floor((weekEnd - thirtyDaysAgo) / (1000 * 60 * 60 * 24)));
  const average = completedTasks.length / days;
  
  return {
    average: average.toFixed(2),
    total: completedTasks.length,
    days: days
  };
}

// Generate markdown report
function generateReport(tasks, allTasks, weekStart, weekEnd) {
  const weekStartStr = formatDate(weekStart);
  const weekEndStr = formatDate(weekEnd);
  const reportDate = formatDate(new Date());
  
  // Filter tasks
  const newTasks = tasks.filter(t => t.isNewThisWeek);
  const completedTasks = tasks.filter(t => t.isCompletedThisWeek);
  const activeTasks = tasks.filter(t => 
    !['done', 'archive'].includes(t.status) && !t.isCompletedThisWeek
  );
  
  // Calculate velocity
  const velocity = calculateVelocity(allTasks, weekStart, weekEnd);
  
  // Group by priority and status
  const byPriority = {
    high: [],
    medium: [],
    low: []
  };
  
  activeTasks.forEach(task => {
    const priority = task.priority.toLowerCase();
    if (byPriority[priority]) {
      byPriority[priority].push(task);
    }
  });
  
  const byStatus = {};
  Object.keys(STATUS_FOLDERS).forEach(status => {
    byStatus[status] = activeTasks.filter(t => t.status === status);
  });
  
  // Build markdown
  let md = `# Weekly Status Report\n\n`;
  md += `**Week:** ${weekStartStr} to ${weekEndStr}\n`;
  md += `**Report Generated:** ${reportDate}\n\n`;
  
  // Summary
  md += `## Summary\n\n`;
  md += `| Metric | Count |\n`;
  md += `|--------|-------|\n`;
  md += `| **New Tasks This Week** | ${newTasks.length} |\n`;
  md += `| **Completed This Week** | ${completedTasks.length} |\n`;
  md += `| **Active Tasks** | ${activeTasks.length} |\n`;
  md += `| **Velocity (avg/day)** | ${velocity.average} tasks/day (${velocity.total} tasks in last ${velocity.days} days) |\n`;
  md += `\n`;
  
  // New tasks this week
  md += `## New Tasks This Week (${newTasks.length})\n\n`;
  if (newTasks.length === 0) {
    md += `*No new tasks created this week.*\n\n`;
  } else {
    md += `| Task ID | Title | Type | Priority | Assignee | Status |\n`;
    md += `|---------|-------|------|----------|----------|--------|\n`;
    for (const task of newTasks.sort((a, b) => (b.createdDate || 0) - (a.createdDate || 0))) {
      md += `| ${task.id} | ${task.title} | ${task.type} | ${task.priority} | ${task.assignee} | ${task.status} |\n`;
    }
    md += `\n`;
  }
  
  // Completed tasks this week
  md += `## Completed Tasks This Week (${completedTasks.length})\n\n`;
  if (completedTasks.length === 0) {
    md += `*No tasks completed this week.*\n\n`;
  } else {
    md += `| Task ID | Title | Type | Priority | Assignee | Completed Date |\n`;
    md += `|---------|-------|------|----------|----------|----------------|\n`;
    for (const task of completedTasks.sort((a, b) => (b.completionDate || 0) - (a.completionDate || 0))) {
      const completedDateStr = task.completionDate ? formatDate(task.completionDate) : 'Unknown';
      md += `| ${task.id} | ${task.title} | ${task.type} | ${task.priority} | ${task.assignee} | ${completedDateStr} |\n`;
    }
    md += `\n`;
  }
  
  // Tasks by priority
  md += `## Active Tasks by Priority\n\n`;
  
  for (const [priority, priorityTasks] of Object.entries(byPriority)) {
    if (priorityTasks.length === 0) continue;
    
    md += `### ${priority.charAt(0).toUpperCase() + priority.slice(1)} Priority (${priorityTasks.length})\n\n`;
    md += `| Task ID | Title | Assignee | Status | Due Date |\n`;
    md += `|---------|-------|----------|--------|----------|\n`;
    for (const task of priorityTasks) {
      const dueDateStr = task.dueDate ? formatDate(task.dueDate) : 'N/A';
      md += `| ${task.id} | ${task.title} | ${task.assignee} | ${task.status} | ${dueDateStr} |\n`;
    }
    md += `\n`;
  }
  
  // Tasks by status
  md += `## Active Tasks by Status\n\n`;
  
  for (const [status, statusTasks] of Object.entries(byStatus)) {
    if (statusTasks.length === 0 || ['done', 'archive'].includes(status)) continue;
    
    const emoji = {
      'backlog': '📋',
      'todo': '📝',
      'in-progress': '⚙️',
      'review': '👀'
    }[status] || '•';
    
    md += `### ${emoji} ${status} (${statusTasks.length})\n\n`;
    md += `| Task ID | Title | Priority | Assignee | Due Date |\n`;
    md += `|---------|-------|----------|----------|----------|\n`;
    for (const task of statusTasks) {
      const dueDateStr = task.dueDate ? formatDate(task.dueDate) : 'N/A';
      md += `| ${task.id} | ${task.title} | ${task.priority} | ${task.assignee} | ${dueDateStr} |\n`;
    }
    md += `\n`;
  }
  
  return md;
}

// Main function
function generateReportFile() {
  try {
    const { start: weekStart, end: weekEnd } = getWeekRange();
    
    console.log('Generating weekly status report...');
    console.log(`Week: ${formatDate(weekStart)} to ${formatDate(weekEnd)}`);
    
    // Ensure reports directory exists
    if (!fs.existsSync(REPORTS_PATH)) {
      fs.mkdirSync(REPORTS_PATH, { recursive: true });
    }
    
    console.log('Scanning task files...');
    const { tasks, allTasks } = scanAllTasks(weekStart, weekEnd);
    
    console.log(`Found ${allTasks.length} total tasks`);
    console.log('Generating report...');
    
    const report = generateReport(tasks, allTasks, weekStart, weekEnd);
    
    // Generate filename
    const reportFilename = `week-${formatDate(weekStart)}.md`;
    const reportPath = path.join(REPORTS_PATH, reportFilename);
    
    fs.writeFileSync(reportPath, report, 'utf8');
    
    const newTasksCount = tasks.filter(t => t.isNewThisWeek).length;
    const completedCount = tasks.filter(t => t.isCompletedThisWeek).length;
    
    console.log(`\n✅ Weekly report generated successfully!`);
    console.log(`   Location: ${reportPath}`);
    console.log(`   Week: ${formatDate(weekStart)} to ${formatDate(weekEnd)}`);
    console.log(`   New tasks: ${newTasksCount}`);
    console.log(`   Completed tasks: ${completedCount}\n`);
    
  } catch (error) {
    console.error('Error generating report:', error.message);
    if (error.stack) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Run the script
generateReportFile();

