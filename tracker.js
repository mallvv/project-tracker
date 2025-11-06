#!/usr/bin/env node

const { Command } = require('commander');
const { spawn } = require('child_process');
const path = require('path');

// Handle chalk with fallback
let chalk;
try {
  chalk = require('chalk');
} catch (e) {
  chalk = {
    red: (str) => str,
    green: (str) => str,
    yellow: (str) => str,
    blue: (str) => str
  };
}

const program = new Command();

// Get scripts directory
const SCRIPTS_DIR = path.join(__dirname, 'scripts');

// Helper function to run a script
function runScript(scriptName, args = []) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(SCRIPTS_DIR, scriptName);
    
    // Check if script exists
    const fs = require('fs');
    if (!fs.existsSync(scriptPath)) {
      reject(new Error(`Script not found: ${scriptName}`));
      return;
    }
    
    const child = spawn('node', [scriptPath, ...args], {
      stdio: 'inherit',
      cwd: __dirname
    });
    
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        // Don't reject, just exit with the same code
        process.exit(code || 1);
      }
    });
    
    child.on('error', (error) => {
      reject(new Error(`Failed to execute script: ${error.message}`));
    });
  });
}

// Program configuration
program
  .name('tracker')
  .description('Project Tracker CLI - Manage tasks and track project progress')
  .version('1.0.0');

// Create command
program
  .command('create')
  .description('Create a new task interactively')
  .action(async () => {
    try {
      await runScript('create-task.js');
    } catch (error) {
      console.error(chalk.red(`\nError: ${error.message}\n`));
      process.exit(1);
    }
  });

// Move command
program
  .command('move')
  .description('Move a task to a different status')
  .argument('<task-id>', 'Task ID (e.g., TASK-001)')
  .argument('<status>', 'Target status (backlog, todo, in-progress, review, done, archive)')
  .action(async (taskId, status) => {
    try {
      await runScript('move-task.js', [taskId, status]);
    } catch (error) {
      console.error(chalk.red(`\nError: ${error.message}\n`));
      process.exit(1);
    }
  });

// Assign command
program
  .command('assign')
  .description('Assign a task to a team member')
  .argument('<task-id>', 'Task ID (e.g., TASK-001)')
  .argument('<assignee>', 'Assignee email or name')
  .action(async (taskId, assignee) => {
    try {
      await runScript('assign-task.js', [taskId, assignee]);
    } catch (error) {
      console.error(chalk.red(`\nError: ${error.message}\n`));
      process.exit(1);
    }
  });

// Comment command
program
  .command('comment')
  .description('Add a comment to a task')
  .argument('<task-id>', 'Task ID (e.g., TASK-001)')
  .argument('<comment>', 'Comment text')
  .option('-a, --author <author>', 'Author name (defaults to environment variable or system user)')
  .action(async (taskId, comment, options) => {
    try {
      const args = [taskId, comment];
      if (options.author) {
        args.push(options.author);
      }
      await runScript('add-comment.js', args);
    } catch (error) {
      console.error(chalk.red(`\nError: ${error.message}\n`));
      process.exit(1);
    }
  });

// Search command
program
  .command('search')
  .description('Search tasks by various criteria')
  .option('-a, --assignee <email>', 'Filter by assignee')
  .option('-p, --priority <level>', 'Filter by priority (high, medium, low)')
  .option('-t, --type <type>', 'Filter by type (feature, bug, enhancement)')
  .option('--tags <tags>', 'Filter by tags (comma-separated)')
  .option('-k, --keyword <text>', 'Search keyword in title, description, and comments')
  .action(async (options) => {
    try {
      const args = [];
      
      if (options.assignee) {
        args.push('--assignee', options.assignee);
      }
      if (options.priority) {
        args.push('--priority', options.priority);
      }
      if (options.type) {
        args.push('--type', options.type);
      }
      if (options.tags) {
        args.push('--tags', options.tags);
      }
      if (options.keyword) {
        args.push('--keyword', options.keyword);
      }
      
      if (args.length === 0) {
        console.error(chalk.red('\nError: At least one search criteria must be provided\n'));
        console.error('Use "tracker search --help" for available options');
        process.exit(1);
      }
      
      await runScript('search-tasks.js', args);
    } catch (error) {
      console.error(chalk.red(`\nError: ${error.message}\n`));
      process.exit(1);
    }
  });

// Report command
program
  .command('report')
  .description('Generate weekly status report')
  .action(async () => {
    try {
      await runScript('generate-report.js');
    } catch (error) {
      console.error(chalk.red(`\nError: ${error.message}\n`));
      process.exit(1);
    }
  });

// Dashboard command
program
  .command('dashboard')
  .description('Generate project dashboard')
  .action(async () => {
    try {
      await runScript('generate-dashboard.js');
    } catch (error) {
      console.error(chalk.red(`\nError: ${error.message}\n`));
      process.exit(1);
    }
  });

// Parse arguments
program.parse();

// Show help if no command provided
if (!process.argv.slice(2).length) {
  program.outputHelp();
}

