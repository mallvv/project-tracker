# Project Tracking System

A folder-based project tracking system to organize and manage work items through their lifecycle from conception to completion.

## Directory Structure

This tracking system uses a simple folder-based workflow to organize tasks and projects:

- **`/backlog/`** - Ideas, potential projects, and tasks that haven't been prioritized yet. Items here are not actively being worked on but are being considered for future work.

- **`/todo/`** - Tasks and projects that have been prioritized and are ready to be started. These are the next items in your queue.

- **`/in-progress/`** - Active work items currently being worked on. Move items here when you start working on them.

- **`/review/`** - Completed work that needs to be reviewed, tested, or validated before being marked as done. This includes code reviews, quality checks, or stakeholder approvals.

- **`/done/`** - Completed and approved work items. Items here are finished and have passed all review stages.

- **`/archive/`** - Historical records of completed work. Periodically move items from `/done/` to `/archive/` to keep the done folder manageable.

- **`/templates/`** - Reusable templates for creating new tasks, issues, or project documentation. Use these to maintain consistency across your work items.

- **`/scripts/`** - Utility scripts for automating tasks related to project tracking, such as generating reports, moving items between folders, or batch operations.

- **`/queries/`** - Saved search queries, filters, or reports that help you find and analyze work items across the system.

## How to Use

### Starting a New Project or Task

1. **Create a new file or folder** in `/backlog/` with a descriptive name (e.g., `implement-user-authentication.md` or `refactor-api-endpoints/`)
2. Document the task details, requirements, and any relevant information
3. When ready to prioritize, move it to `/todo/`

### Moving Through the Workflow

1. **Backlog → Todo**: When you've decided to work on an item, move it from `/backlog/` to `/todo/`
2. **Todo → In Progress**: When you start actively working, move it to `/in-progress/`
3. **In Progress → Review**: When the work is complete, move it to `/review/` for validation
4. **Review → Done**: After passing review, move it to `/done/`
5. **Done → Archive**: Periodically archive old completed items to keep `/done/` organized

### Best Practices

- **Use descriptive names**: Name files and folders clearly so you can quickly understand what they contain
- **Add documentation**: Include context, requirements, and notes in each item
- **Regular maintenance**: Periodically review and archive completed items
- **Use templates**: Create templates in `/templates/` for common task types to maintain consistency
- **Keep it clean**: Don't let items sit too long in any stage—move them along or back to backlog if priorities change

### File Naming Convention

Consider using a consistent naming pattern:
- `YYYY-MM-DD-task-name.md` for dated items
- `project-name-feature-name/` for folder-based projects
- `type-description.md` (e.g., `bug-issue-123.md`, `feature-user-profile.md`)

### Automation

The `/scripts/` folder can contain automation tools to:
- Generate reports on work status
- Move items between folders based on criteria
- Create new items from templates
- Generate statistics and metrics

## Example Workflow

```
1. Create "implement-dark-mode.md" in /backlog/
2. After planning, move to /todo/
3. Start coding → move to /in-progress/
4. Code complete → move to /review/
5. Review passes → move to /done/
6. After a month → move to /archive/
```

This system provides a simple, visual way to track your work without complex tools, making it easy to see what needs attention and what's been completed.

