#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Get the project tracker root directory (parent of scripts folder)
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DONE_PATH = path.join(PROJECT_ROOT, 'done');
const ARCHIVE_PATH = path.join(PROJECT_ROOT, 'archive');
const REPORTS_PATH = path.join(PROJECT_ROOT, 'reports');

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
  
  return { frontmatter, bodyContent, frontmatterText };
}

// Parse date string
function parseDate(dateString) {
  if (!dateString || dateString === 'YYYY-MM-DD') return null;
  const date = new Date(dateString);
  return isNaN(date.getTime()) ? null : date;
}

// Extract completion date from comments
function extractCompletionDate(bodyContent) {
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

// Get year-month format (YYYY-MM)
function getYearMonth(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

// Check if date is older than N days
function isOlderThanDays(date, days) {
  if (!date) return false;
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - days);
  cutoffDate.setHours(0, 0, 0, 0);
  return date < cutoffDate;
}

// Calculate days since date
function daysSince(date) {
  if (!date) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffTime = today - date;
  return Math.floor(diffTime / (1000 * 60 * 60 * 24));
}

// Update task status to archive
function updateTaskStatus(taskContent) {
  const { frontmatterText, bodyContent } = parseFrontmatter(taskContent);
  
  // Update status field in frontmatter
  const statusRegex = /^(status:\s*)([^\s#]+)(\s*#.*)?$/m;
  const updatedFrontmatter = frontmatterText.replace(statusRegex, `$1archive$3`);
  
  // Add archive comment
  const timestamp = getCurrentTimestamp();
  const commentEntry = `### ${timestamp} - System\nTask archived (moved from done folder).\n`;
  
  const commentsRegex = /(## Comments\s*\n)/;
  let updatedBody = bodyContent;
  const match = updatedBody.match(commentsRegex);
  
  if (match) {
    const insertIndex = match.index + match[0].length;
    updatedBody = updatedBody.slice(0, insertIndex) + '\n' + commentEntry + '\n' + updatedBody.slice(insertIndex);
  } else {
    updatedBody = updatedBody + '\n\n## Comments\n\n' + commentEntry;
  }
  
  return `---\n${updatedFrontmatter}\n---\n\n${updatedBody}`;
}

// Get current timestamp
function getCurrentTimestamp() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Scan done folder for tasks to archive
function findTasksToArchive() {
  const tasksToArchive = [];
  
  if (!fs.existsSync(DONE_PATH)) {
    console.log('No "done" folder found. Nothing to archive.');
    return tasksToArchive;
  }
  
  const files = fs.readdirSync(DONE_PATH);
  
  for (const file of files) {
    if (!file.endsWith('.md')) continue;
    
    const filePath = path.join(DONE_PATH, file);
    
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      const parsed = parseFrontmatter(content);
      
      if (!parsed || !parsed.frontmatter.id) continue;
      
      const frontmatter = parsed.frontmatter;
      const completionDate = extractCompletionDate(parsed.bodyContent) || 
                            parseDate(frontmatter.created_date);
      
      if (!completionDate) {
        console.warn(`Warning: Could not determine completion date for ${file}. Skipping.`);
        continue;
      }
      
      // Check if older than 30 days
      if (isOlderThanDays(completionDate, 30)) {
        tasksToArchive.push({
          id: frontmatter.id,
          title: frontmatter.title || 'Untitled',
          type: frontmatter.type || 'unknown',
          priority: frontmatter.priority || 'low',
          assignee: frontmatter.assignee || 'Unassigned',
          completionDate: completionDate,
          yearMonth: getYearMonth(completionDate),
          filename: file,
          filePath: filePath,
          content: content
        });
      }
    } catch (error) {
      console.warn(`Warning: Could not process ${filePath}: ${error.message}`);
    }
  }
  
  return tasksToArchive;
}

// Archive tasks
function archiveTasks(tasks) {
  const archived = [];
  const errors = [];
  
  // Group tasks by year-month
  const tasksByMonth = {};
  tasks.forEach(task => {
    if (!tasksByMonth[task.yearMonth]) {
      tasksByMonth[task.yearMonth] = [];
    }
    tasksByMonth[task.yearMonth].push(task);
  });
  
  // Process each month group
  for (const [yearMonth, monthTasks] of Object.entries(tasksByMonth)) {
    const archiveMonthPath = path.join(ARCHIVE_PATH, yearMonth);
    
    // Create archive month folder if it doesn't exist
    if (!fs.existsSync(archiveMonthPath)) {
      fs.mkdirSync(archiveMonthPath, { recursive: true });
      console.log(`Created archive folder: ${yearMonth}`);
    }
    
    // Move each task
    for (const task of monthTasks) {
      try {
        // Update task content (status to archive, add comment)
        const updatedContent = updateTaskStatus(task.content);
        
        // Write to archive location
        const archiveFilePath = path.join(archiveMonthPath, task.filename);
        fs.writeFileSync(archiveFilePath, updatedContent, 'utf8');
        
        // Delete from done folder
        fs.unlinkSync(task.filePath);
        
        archived.push({
          ...task,
          archivePath: archiveFilePath
        });
        
        console.log(`  ✅ Archived ${task.id} to ${yearMonth}/`);
      } catch (error) {
        errors.push({
          task: task,
          error: error.message
        });
        console.error(`  ❌ Error archiving ${task.id}: ${error.message}`);
      }
    }
  }
  
  return { archived, errors };
}

// Generate archive summary report
function generateArchiveReport(archivedTasks, archiveDate) {
  // Group by month
  const byMonth = {};
  archivedTasks.forEach(task => {
    if (!byMonth[task.yearMonth]) {
      byMonth[task.yearMonth] = [];
    }
    byMonth[task.yearMonth].push(task);
  });
  
  // Count by type and priority
  const byType = {};
  const byPriority = {};
  
  archivedTasks.forEach(task => {
    byType[task.type] = (byType[task.type] || 0) + 1;
    byPriority[task.priority] = (byPriority[task.priority] || 0) + 1;
  });
  
  let report = `# Archive Summary Report\n\n`;
  report += `**Archive Date:** ${archiveDate}\n`;
  report += `**Total Tasks Archived:** ${archivedTasks.length}\n\n`;
  
  // Summary by month
  report += `## Tasks Archived by Month\n\n`;
  report += `| Month | Count |\n`;
  report += `|-------|-------|\n`;
  for (const [month, tasks] of Object.entries(byMonth).sort()) {
    report += `| ${month} | ${tasks.length} |\n`;
  }
  report += `\n`;
  
  // Summary by type
  report += `## Tasks by Type\n\n`;
  report += `| Type | Count |\n`;
  report += `|------|-------|\n`;
  for (const [type, count] of Object.entries(byType).sort()) {
    report += `| ${type} | ${count} |\n`;
  }
  report += `\n`;
  
  // Summary by priority
  report += `## Tasks by Priority\n\n`;
  report += `| Priority | Count |\n`;
  report += `|----------|-------|\n`;
  for (const [priority, count] of Object.entries(byPriority).sort()) {
    report += `| ${priority} | ${count} |\n`;
  }
  report += `\n`;
  
  // Detailed list
  report += `## Archived Tasks\n\n`;
  report += `| Task ID | Title | Type | Priority | Assignee | Completion Date | Archive Location |\n`;
  report += `|---------|-------|------|----------|----------|-----------------|------------------|\n`;
  
  for (const task of archivedTasks.sort((a, b) => {
    // Sort by completion date, then by task ID
    if (a.completionDate.getTime() !== b.completionDate.getTime()) {
      return a.completionDate - b.completionDate;
    }
    return a.id.localeCompare(b.id);
  })) {
    const completionDateFormatted = task.completionDate.toISOString().split('T')[0];
    report += `| ${task.id} | ${task.title} | ${task.type} | ${task.priority} | ${task.assignee} | ${completionDateFormatted} | ${task.yearMonth}/ |\n`;
  }
  
  return report;
}

// Main function
function archiveTasksMain() {
  try {
    console.log('Archive Tasks Script');
    console.log('====================\n');
    console.log('Scanning done folder for tasks older than 30 days...\n');
    
    // Ensure archive folder exists
    if (!fs.existsSync(ARCHIVE_PATH)) {
      fs.mkdirSync(ARCHIVE_PATH, { recursive: true });
      console.log('Created archive folder.\n');
    }
    
    // Find tasks to archive
    const tasksToArchive = findTasksToArchive();
    
    if (tasksToArchive.length === 0) {
      console.log('No tasks found that are older than 30 days.\n');
      process.exit(0);
    }
    
    console.log(`Found ${tasksToArchive.length} task(s) to archive:\n`);
    
    // Show preview
    for (const task of tasksToArchive) {
      const daysOld = daysSince(task.completionDate);
      console.log(`  ${task.id}: ${task.title} (completed ${daysOld} days ago, ${task.yearMonth})`);
    }
    
    console.log('\nArchiving tasks...\n');
    
    // Archive tasks
    const { archived, errors } = archiveTasks(tasksToArchive);
    
    console.log(`\n${'='.repeat(70)}`);
    console.log(`Archive Summary`);
    console.log(`${'='.repeat(70)}\n`);
    console.log(`✅ Successfully archived: ${archived.length} task(s)`);
    if (errors.length > 0) {
      console.log(`❌ Errors: ${errors.length} task(s)`);
    }
    console.log('');
    
    // Generate archive report
    if (archived.length > 0) {
      console.log('Generating archive summary report...');
      
      // Ensure reports directory exists
      if (!fs.existsSync(REPORTS_PATH)) {
        fs.mkdirSync(REPORTS_PATH, { recursive: true });
      }
      
      const archiveDate = getCurrentTimestamp();
      const report = generateArchiveReport(archived, archiveDate);
      const reportFilename = `archive-${archiveDate}.md`;
      const reportPath = path.join(REPORTS_PATH, reportFilename);
      
      fs.writeFileSync(reportPath, report, 'utf8');
      console.log(`✅ Archive report saved: ${reportPath}\n`);
    }
    
    // Suggest dashboard update
    console.log('💡 Tip: Run generate-dashboard.js to update the dashboard with archived items.\n');
    
    if (errors.length > 0) {
      console.log('Errors encountered:');
      errors.forEach(({ task, error }) => {
        console.log(`  - ${task.id}: ${error}`);
      });
      console.log('');
    }
    
  } catch (error) {
    console.error('Error during archiving:', error.message);
    if (error.stack) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Run the script
archiveTasksMain();

