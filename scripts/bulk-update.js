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
    
    // Handle arrays (for tags)
    if (value.startsWith('[') && value.endsWith(']')) {
      const arrayContent = value.slice(1, -1).trim();
      frontmatter[key] = arrayContent ? arrayContent.split(',').map(v => v.trim().replace(/^["']|["']$/g, '')) : [];
    } else {
      frontmatter[key] = value;
    }
  }
  
  return { frontmatter, bodyContent, frontmatterText };
}

// Update frontmatter field
function updateFrontmatterField(frontmatterText, field, newValue, isArray = false) {
  let regex;
  
  if (isArray) {
    // For arrays (tags)
    const arrayRegex = new RegExp(`^(${field}:\\s*)\\[([^\\]]*)\\](\\s*#.*)?$`, 'm');
    const arrayValue = Array.isArray(newValue) ? newValue.join(', ') : newValue;
    return frontmatterText.replace(arrayRegex, `$1[${arrayValue}]$3`);
  } else {
    // For regular fields
    regex = new RegExp(`^(${field}:\\s*)(["']?)([^"'\\n]*)\\2(\\s*#.*)?$`, 'm');
    // Escape quotes in value if needed
    const escapedValue = newValue.replace(/"/g, '\\"');
    return frontmatterText.replace(regex, `$1"${escapedValue}"$4`);
  }
}

// Add bulk update comment to the comments section
function addBulkUpdateComment(bodyContent, updates) {
  const timestamp = getCurrentTimestamp();
  const updateParts = [];
  
  if (updates.priority) updateParts.push(`priority: ${updates.priority.old} → ${updates.priority.new}`);
  if (updates.dueDate) updateParts.push(`due date: ${updates.dueDate.old} → ${updates.dueDate.new}`);
  if (updates.tags) updateParts.push(`tags: [${updates.tags.old.join(', ')}] → [${updates.tags.new.join(', ')}]`);
  
  const updateText = updateParts.join('; ');
  const commentEntry = `### ${timestamp} - System\nBulk update: ${updateText}.\n`;
  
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

// Validate date format (YYYY-MM-DD)
function isValidDate(dateString) {
  const regex = /^\d{4}-\d{2}-\d{2}$/;
  if (!regex.test(dateString)) return false;
  const date = new Date(dateString);
  return date instanceof Date && !isNaN(date);
}

// Validate priority
function isValidPriority(priority) {
  return ['high', 'medium', 'low'].includes(priority.toLowerCase());
}

// Reconstruct the full markdown content with updated frontmatter
function reconstructMarkdown(frontmatterText, bodyContent) {
  return `---\n${frontmatterText}\n---\n\n${bodyContent}`;
}

// Parse command-line arguments
function parseArguments() {
  const args = process.argv.slice(2);
  const taskIds = [];
  const updates = {};
  let currentArg = 0;
  
  // Parse task IDs (until we hit a -- flag)
  while (currentArg < args.length && !args[currentArg].startsWith('--')) {
    const taskId = args[currentArg].toUpperCase();
    if (taskId.match(/^TASK-\d+$/)) {
      taskIds.push(taskId);
    } else {
      console.warn(`Warning: "${args[currentArg]}" is not a valid task ID format. Skipping...`);
    }
    currentArg++;
  }
  
  // Parse update flags
  while (currentArg < args.length) {
    const arg = args[currentArg];
    
    if (arg === '--priority' && currentArg + 1 < args.length) {
      const priority = args[++currentArg].toLowerCase();
      if (isValidPriority(priority)) {
        updates.priority = priority;
      } else {
        console.error(`Error: Invalid priority "${priority}". Must be: high, medium, or low`);
        process.exit(1);
      }
    } else if (arg === '--due-date' && currentArg + 1 < args.length) {
      const dueDate = args[++currentArg];
      if (isValidDate(dueDate)) {
        updates.dueDate = dueDate;
      } else {
        console.error(`Error: Invalid date format "${dueDate}". Expected: YYYY-MM-DD`);
        process.exit(1);
      }
    } else if (arg === '--tags' && currentArg + 1 < args.length) {
      const tags = args[++currentArg].split(',').map(t => t.trim()).filter(t => t);
      updates.tags = tags;
    } else if (arg === '--help' || arg === '-h') {
      return null; // Signal to show help
    } else {
      console.error(`Error: Unknown option "${arg}"`);
      process.exit(1);
    }
    
    currentArg++;
  }
  
  return { taskIds, updates };
}

// Show help message
function showHelp() {
  console.log('\nUsage: node bulk-update.js <task-id-1> [task-id-2] ... [options]');
  console.log('\nOptions:');
  console.log('  --priority <level>     Update priority (high/medium/low)');
  console.log('  --due-date <date>      Update due date (YYYY-MM-DD)');
  console.log('  --tags <tag1,tag2>     Update tags (comma-separated, replaces existing)');
  console.log('  --help, -h             Show this help message');
  console.log('\nExamples:');
  console.log('  node bulk-update.js TASK-001 TASK-002 --priority high');
  console.log('  node bulk-update.js TASK-001 TASK-002 TASK-003 --due-date 2024-12-31');
  console.log('  node bulk-update.js TASK-001 TASK-002 --tags urgent,blocked');
  console.log('  node bulk-update.js TASK-001 TASK-002 --priority high --due-date 2024-12-31 --tags urgent\n');
}

// Main function
function bulkUpdate() {
  try {
    const parsed = parseArguments();
    
    if (parsed === null) {
      showHelp();
      process.exit(0);
    }
    
    const { taskIds, updates } = parsed;
    
    // Validate inputs
    if (taskIds.length === 0) {
      console.error('Error: No task IDs provided.');
      showHelp();
      process.exit(1);
    }
    
    if (Object.keys(updates).length === 0) {
      console.error('Error: No update fields specified. Use --priority, --due-date, or --tags');
      showHelp();
      process.exit(1);
    }
    
    console.log(`\nBulk Update Operation`);
    console.log(`=====================`);
    console.log(`Task IDs: ${taskIds.join(', ')}`);
    console.log(`Updates: ${Object.keys(updates).join(', ')}\n`);
    
    const results = [];
    const notFound = [];
    
    // Process each task
    for (const taskId of taskIds) {
      console.log(`Processing ${taskId}...`);
      
      const taskInfo = findTaskFile(taskId);
      
      if (!taskInfo) {
        notFound.push(taskId);
        console.log(`  ❌ Task ${taskId} not found`);
        continue;
      }
      
      // Read the task file
      const taskContent = fs.readFileSync(taskInfo.filePath, 'utf8');
      const { frontmatter, bodyContent, frontmatterText } = parseFrontmatter(taskContent);
      
      const before = {
        id: taskId,
        title: frontmatter.title || 'Untitled',
        priority: frontmatter.priority || 'low',
        dueDate: frontmatter.due_date || '',
        tags: frontmatter.tags || []
      };
      
      let updatedFrontmatter = frontmatterText;
      const updateDetails = {};
      
      // Apply updates
      if (updates.priority) {
        const oldPriority = before.priority;
        updatedFrontmatter = updateFrontmatterField(updatedFrontmatter, 'priority', updates.priority);
        updateDetails.priority = { old: oldPriority, new: updates.priority };
      }
      
      if (updates.dueDate) {
        const oldDueDate = before.dueDate || 'N/A';
        updatedFrontmatter = updateFrontmatterField(updatedFrontmatter, 'due_date', updates.dueDate);
        updateDetails.dueDate = { old: oldDueDate, new: updates.dueDate };
      }
      
      if (updates.tags) {
        const oldTags = before.tags || [];
        updatedFrontmatter = updateFrontmatterField(updatedFrontmatter, 'tags', updates.tags, true);
        updateDetails.tags = { old: oldTags, new: updates.tags };
      }
      
      // Add bulk update comment
      const updatedBody = addBulkUpdateComment(bodyContent, updateDetails);
      
      // Reconstruct the full content
      const updatedContent = reconstructMarkdown(updatedFrontmatter, updatedBody);
      
      // Write back to file
      fs.writeFileSync(taskInfo.filePath, updatedContent, 'utf8');
      
      const after = {
        priority: updates.priority || before.priority,
        dueDate: updates.dueDate || before.dueDate,
        tags: updates.tags || before.tags
      };
      
      results.push({
        taskId,
        title: before.title,
        folder: taskInfo.folder,
        before,
        after
      });
      
      console.log(`  ✅ Updated ${taskId}`);
    }
    
    // Display summary
    console.log(`\n${'='.repeat(70)}`);
    console.log(`Bulk Update Summary`);
    console.log(`${'='.repeat(70)}\n`);
    
    if (results.length > 0) {
      console.log(`✅ Successfully updated ${results.length} task(s):\n`);
      
      for (const result of results) {
        console.log(`Task: ${result.taskId} - ${result.title}`);
        console.log(`Location: ${result.folder}/${result.taskId}*.md`);
        
        if (updates.priority) {
          console.log(`  Priority: ${result.before.priority} → ${result.after.priority}`);
        }
        if (updates.dueDate) {
          console.log(`  Due Date: ${result.before.dueDate || 'N/A'} → ${result.after.dueDate}`);
        }
        if (updates.tags) {
          console.log(`  Tags: [${result.before.tags.join(', ')}] → [${result.after.tags.join(', ')}]`);
        }
        console.log('');
      }
    }
    
    if (notFound.length > 0) {
      console.log(`❌ Could not find ${notFound.length} task(s): ${notFound.join(', ')}\n`);
    }
    
    console.log(`${'='.repeat(70)}\n`);
    
  } catch (error) {
    console.error('Error during bulk update:', error.message);
    if (error.stack) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Run the script
bulkUpdate();

