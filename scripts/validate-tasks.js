#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Get the project tracker root directory (parent of scripts folder)
const PROJECT_ROOT = path.resolve(__dirname, '..');

// Status folders to scan
const STATUS_FOLDERS = {
  'backlog': 'backlog',
  'todo': 'todo',
  'in-progress': 'in-progress',
  'review': 'review',
  'done': 'done',
  'archive': 'archive'
};

// Required fields for tasks
const REQUIRED_FIELDS = ['id', 'title', 'status'];

// Valid field values
const VALID_STATUSES = ['backlog', 'todo', 'in-progress', 'review', 'done', 'archive'];
const VALID_PRIORITIES = ['high', 'medium', 'low'];
const VALID_TYPES = ['feature', 'bug', 'enhancement'];

// Date format regex (YYYY-MM-DD)
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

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

// Validate date format
function isValidDate(dateString) {
  if (!dateString || dateString === 'YYYY-MM-DD') return false;
  if (!DATE_REGEX.test(dateString)) return false;
  
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return false;
  
  // Check if the date string matches the parsed date (prevents invalid dates like 2024-13-45)
  const [year, month, day] = dateString.split('-').map(Number);
  return date.getFullYear() === year && 
         date.getMonth() + 1 === month && 
         date.getDate() === day;
}

// Validate task ID format
function isValidTaskId(id) {
  if (!id) return false;
  return /^TASK-\d+$/.test(id);
}

// Validate task file
function validateTask(filePath, filename) {
  const issues = [];
  
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    
    // Check if file has frontmatter
    const parsed = parseFrontmatter(content);
    if (!parsed) {
      issues.push({
        severity: 'error',
        field: 'frontmatter',
        message: 'Missing or invalid YAML frontmatter'
      });
      return issues;
    }
    
    const { frontmatter } = parsed;
    
    // Check required fields
    for (const field of REQUIRED_FIELDS) {
      if (!frontmatter[field] || frontmatter[field].trim() === '') {
        issues.push({
          severity: 'error',
          field: field,
          message: `Missing required field: ${field}`
        });
      }
    }
    
    // Validate task ID format
    if (frontmatter.id) {
      if (!isValidTaskId(frontmatter.id)) {
        issues.push({
          severity: 'error',
          field: 'id',
          message: `Invalid task ID format: "${frontmatter.id}". Expected format: TASK-XXX`
        });
      }
    }
    
    // Validate status
    if (frontmatter.status) {
      if (!VALID_STATUSES.includes(frontmatter.status)) {
        issues.push({
          severity: 'error',
          field: 'status',
          message: `Invalid status: "${frontmatter.status}". Valid values: ${VALID_STATUSES.join(', ')}`
        });
      }
    }
    
    // Validate priority
    if (frontmatter.priority) {
      if (!VALID_PRIORITIES.includes(frontmatter.priority.toLowerCase())) {
        issues.push({
          severity: 'warning',
          field: 'priority',
          message: `Invalid priority: "${frontmatter.priority}". Valid values: ${VALID_PRIORITIES.join(', ')}`
        });
      }
    }
    
    // Validate type
    if (frontmatter.type) {
      if (!VALID_TYPES.includes(frontmatter.type.toLowerCase())) {
        issues.push({
          severity: 'warning',
          field: 'type',
          message: `Invalid type: "${frontmatter.type}". Valid values: ${VALID_TYPES.join(', ')}`
        });
      }
    }
    
    // Validate date fields
    if (frontmatter.created_date) {
      if (!isValidDate(frontmatter.created_date)) {
        issues.push({
          severity: 'error',
          field: 'created_date',
          message: `Invalid date format: "${frontmatter.created_date}". Expected format: YYYY-MM-DD`
        });
      }
    }
    
    if (frontmatter.due_date) {
      if (!isValidDate(frontmatter.due_date)) {
        issues.push({
          severity: 'error',
          field: 'due_date',
          message: `Invalid date format: "${frontmatter.due_date}". Expected format: YYYY-MM-DD`
        });
      } else {
        // Check if due date is in the past (warning only)
        const dueDate = new Date(frontmatter.due_date);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (dueDate < today && frontmatter.status !== 'done' && frontmatter.status !== 'archive') {
          issues.push({
            severity: 'warning',
            field: 'due_date',
            message: `Due date is in the past: ${frontmatter.due_date}`
          });
        }
      }
    }
    
    // Validate tags (should be array)
    if (frontmatter.tags && !Array.isArray(frontmatter.tags)) {
      issues.push({
        severity: 'warning',
        field: 'tags',
        message: 'Tags should be an array'
      });
    }
    
    // Check if filename matches task ID
    if (frontmatter.id && !filename.startsWith(frontmatter.id)) {
      issues.push({
        severity: 'warning',
        field: 'filename',
        message: `Filename "${filename}" does not start with task ID "${frontmatter.id}"`
      });
    }
    
  } catch (error) {
    issues.push({
      severity: 'error',
      field: 'file',
      message: `Error reading file: ${error.message}`
    });
  }
  
  return issues;
}

// Scan all status folders and validate tasks
function validateAllTasks() {
  const allTasks = [];
  const taskIds = new Map();
  const allIssues = [];
  
  for (const [status, folder] of Object.entries(STATUS_FOLDERS)) {
    const folderPath = path.join(PROJECT_ROOT, folder);
    
    if (!fs.existsSync(folderPath)) {
      continue;
    }
    
    // Check archive subfolders
    let files = [];
    if (folder === 'archive') {
      // Archive has year-month subfolders
      const archiveDirs = fs.readdirSync(folderPath, { withFileTypes: true })
        .filter(dirent => dirent.isDirectory())
        .map(dirent => dirent.name);
      
      for (const archiveDir of archiveDirs) {
        const archivePath = path.join(folderPath, archiveDir);
        const archiveFiles = fs.readdirSync(archivePath)
          .filter(f => f.endsWith('.md'))
          .map(f => ({ file: f, path: path.join(archivePath, f), folder: `${folder}/${archiveDir}` }));
        files.push(...archiveFiles);
      }
    } else {
      files = fs.readdirSync(folderPath)
        .filter(f => f.endsWith('.md'))
        .map(f => ({ file: f, path: path.join(folderPath, f), folder: folder }));
    }
    
    for (const fileInfo of files) {
      const issues = validateTask(fileInfo.path, fileInfo.file);
      
      if (issues.length > 0) {
        allIssues.push({
          file: fileInfo.path,
          filename: fileInfo.file,
          folder: fileInfo.folder,
          issues: issues
        });
      }
      
      // Check for duplicate IDs
      try {
        const content = fs.readFileSync(fileInfo.path, 'utf8');
        const parsed = parseFrontmatter(content);
        if (parsed && parsed.frontmatter.id) {
          const taskId = parsed.frontmatter.id;
          if (taskIds.has(taskId)) {
            allIssues.push({
              file: fileInfo.path,
              filename: fileInfo.file,
              folder: fileInfo.folder,
              issues: [{
                severity: 'error',
                field: 'id',
                message: `Duplicate task ID: "${taskId}" (also found in: ${taskIds.get(taskId)})`
              }]
            });
          } else {
            taskIds.set(taskId, fileInfo.path);
          }
          allTasks.push({ id: taskId, path: fileInfo.path, folder: fileInfo.folder });
        }
      } catch (error) {
        // Already handled in validation
      }
    }
  }
  
  return { allTasks, allIssues };
}

// Format and display results
function displayResults(allTasks, allIssues) {
  const errorCount = allIssues.reduce((sum, file) => 
    sum + file.issues.filter(i => i.severity === 'error').length, 0);
  const warningCount = allIssues.reduce((sum, file) => 
    sum + file.issues.filter(i => i.severity === 'warning').length, 0);
  
  console.log('\n' + '='.repeat(70));
  console.log('Validation Results');
  console.log('='.repeat(70));
  console.log(`Total tasks scanned: ${allTasks.length}`);
  console.log(`Files with issues: ${allIssues.length}`);
  console.log(`Errors: ${errorCount}`);
  console.log(`Warnings: ${warningCount}`);
  console.log('='.repeat(70) + '\n');
  
  if (allIssues.length === 0) {
    console.log('✅ All tasks are valid! No issues found.\n');
    return;
  }
  
  // Group by severity
  const errors = allIssues.filter(f => f.issues.some(i => i.severity === 'error'));
  const warnings = allIssues.filter(f => f.issues.some(i => i.severity === 'warning') && 
                                         !f.issues.some(i => i.severity === 'error'));
  
  // Display errors first
  if (errors.length > 0) {
    console.log('❌ ERRORS:\n');
    for (const file of errors) {
      console.log(`File: ${file.folder}/${file.filename}`);
      const errorIssues = file.issues.filter(i => i.severity === 'error');
      for (const issue of errorIssues) {
        console.log(`  ✗ [${issue.field}] ${issue.message}`);
      }
      console.log('');
    }
  }
  
  // Display warnings
  if (warnings.length > 0) {
    console.log('⚠️  WARNINGS:\n');
    for (const file of warnings) {
      console.log(`File: ${file.folder}/${file.filename}`);
      const warningIssues = file.issues.filter(i => i.severity === 'warning');
      for (const issue of warningIssues) {
        console.log(`  ⚠ [${issue.field}] ${issue.message}`);
      }
      console.log('');
    }
  }
  
  console.log('='.repeat(70) + '\n');
}

// Main function
function validateTasks() {
  try {
    console.log('Task Validation Script');
    console.log('=====================\n');
    console.log('Scanning and validating all task files...\n');
    
    const { allTasks, allIssues } = validateAllTasks();
    
    displayResults(allTasks, allIssues);
    
    // Exit with error code if there are critical errors
    const hasErrors = allIssues.some(f => f.issues.some(i => i.severity === 'error'));
    if (hasErrors) {
      console.log('❌ Validation failed. Please fix the errors above.\n');
      process.exit(1);
    } else if (allIssues.length > 0) {
      console.log('⚠️  Validation completed with warnings. Please review the warnings above.\n');
      process.exit(0);
    } else {
      console.log('✅ Validation passed. All tasks are valid!\n');
      process.exit(0);
    }
    
  } catch (error) {
    console.error('Error during validation:', error.message);
    if (error.stack) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Run the script
validateTasks();

