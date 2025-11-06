#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Get the project tracker root directory (parent of scripts folder)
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

// Find task file across all status folders
function findTaskFile(taskId) {
  const searchFolders = Object.values(STATUS_FOLDERS);
  
  for (const folder of searchFolders) {
    const folderPath = path.join(PROJECT_ROOT, folder);
    if (!fs.existsSync(folderPath)) {
      continue;
    }
    
    const files = fs.readdirSync(folderPath);
    for (const file of files) {
      if (file.endsWith('.md') && file.startsWith(taskId)) {
        return {
          filePath: path.join(folderPath, file),
          folder: folder,
          filename: file
        };
      }
    }
  }
  
  return null;
}

// Parse YAML frontmatter from markdown
function parseFrontmatter(content) {
  const frontmatterRegex = /^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/;
  const match = content.match(frontmatterRegex);
  
  if (!match) {
    throw new Error('Invalid frontmatter format');
  }
  
  const frontmatterText = match[1];
  const bodyContent = match[2];
  
  // Parse YAML frontmatter (simple parser for key: value pairs)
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
    
    // Handle arrays (simple case for tags)
    if (value.startsWith('[') && value.endsWith(']')) {
      const arrayContent = value.slice(1, -1).trim();
      frontmatter[key] = arrayContent ? arrayContent.split(',').map(v => v.trim().replace(/^["']|["']$/g, '')) : [];
    } else {
      frontmatter[key] = value;
    }
  }
  
  return { frontmatter, bodyContent, frontmatterText };
}

// Update frontmatter assignee field
function updateFrontmatterAssignee(frontmatterText, newAssignee) {
  // Replace the assignee field, handling quotes and comments
  const assigneeRegex = /^(assignee:\s*)(["']?)([^"'\n]*)\2(\s*#.*)?$/m;
  return frontmatterText.replace(assigneeRegex, `$1"${newAssignee}"$4`);
}

// Add assignment comment to the comments section
function addAssignmentComment(bodyContent, oldAssignee, newAssignee) {
  const timestamp = getCurrentTimestamp();
  const oldAssigneeText = oldAssignee || 'Unassigned';
  const commentEntry = `### ${timestamp} - System\nTask assigned to \`${newAssignee}\`${oldAssignee !== '' ? ` (previously assigned to \`${oldAssigneeText}\`)` : ''}.\n`;
  
  // Find the Comments section
  const commentsRegex = /(## Comments\s*\n)/;
  const match = bodyContent.match(commentsRegex);
  
  if (match) {
    // Insert comment after the Comments header
    const insertIndex = match.index + match[0].length;
    return bodyContent.slice(0, insertIndex) + '\n' + commentEntry + '\n' + bodyContent.slice(insertIndex);
  } else {
    // If Comments section doesn't exist, add it at the end
    return bodyContent + '\n\n## Comments\n\n' + commentEntry;
  }
}

// Get current timestamp in YYYY-MM-DD format
function getCurrentTimestamp() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Validate email format (basic validation)
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

// Send notification (console log for now)
function sendNotification(taskId, assignee, taskTitle) {
  console.log('\n📧 Notification (console):');
  console.log(`   Task: ${taskId} - ${taskTitle}`);
  console.log(`   Assigned to: ${assignee}`);
  console.log(`   You can integrate this with email/Slack/etc. in the future.\n`);
}

// Reconstruct the full markdown content with updated frontmatter
function reconstructMarkdown(frontmatterText, bodyContent) {
  return `---\n${frontmatterText}\n---\n\n${bodyContent}`;
}

// Main function
function assignTask() {
  try {
    // Get command-line arguments
    const args = process.argv.slice(2);
    
    if (args.length < 2) {
      console.error('Usage: node assign-task.js <task-id> <assignee-email>');
      console.error('Example: node assign-task.js TASK-001 john.doe@example.com');
      process.exit(1);
    }
    
    const taskId = args[0].toUpperCase();
    const assignee = args[1].trim();
    
    // Validate task ID format
    if (!taskId.match(/^TASK-\d+$/)) {
      console.error(`Error: Invalid task ID format "${taskId}". Expected format: TASK-XXX`);
      process.exit(1);
    }
    
    // Validate email format (optional but recommended)
    if (!isValidEmail(assignee)) {
      console.warn(`Warning: "${assignee}" doesn't look like a valid email address. Continuing anyway...`);
    }
    
    // Find the task file
    console.log(`Searching for task ${taskId}...`);
    const taskInfo = findTaskFile(taskId);
    
    if (!taskInfo) {
      console.error(`Error: Task ${taskId} not found in any status folder`);
      process.exit(1);
    }
    
    console.log(`Found task in: ${taskInfo.folder}/${taskInfo.filename}`);
    
    // Read the task file
    const taskContent = fs.readFileSync(taskInfo.filePath, 'utf8');
    
    // Parse frontmatter and body
    const { frontmatter, bodyContent, frontmatterText } = parseFrontmatter(taskContent);
    const oldAssignee = frontmatter.assignee || '';
    const taskTitle = frontmatter.title || 'Untitled';
    
    // Check if already assigned to the same person
    if (oldAssignee === assignee) {
      console.log(`Task is already assigned to ${assignee}`);
      process.exit(0);
    }
    
    // Update frontmatter assignee
    const updatedFrontmatter = updateFrontmatterAssignee(frontmatterText, assignee);
    
    // Add assignment comment
    const updatedBody = addAssignmentComment(bodyContent, oldAssignee, assignee);
    
    // Reconstruct the full content
    const updatedContent = reconstructMarkdown(updatedFrontmatter, updatedBody);
    
    // Write back to file
    fs.writeFileSync(taskInfo.filePath, updatedContent, 'utf8');
    
    console.log(`\n✅ Success! Task assigned to ${assignee}`);
    console.log(`   Task ID: ${taskId}`);
    console.log(`   Task: ${taskTitle}`);
    if (oldAssignee) {
      console.log(`   Previous assignee: ${oldAssignee}`);
    }
    console.log(`   File: ${taskInfo.folder}/${taskInfo.filename}\n`);
    
    // Send notification (console log for now)
    sendNotification(taskId, assignee, taskTitle);
    
  } catch (error) {
    console.error('Error assigning task:', error.message);
    if (error.stack) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Run the script
assignTask();

