---
name: access-rules
description: TaskFlow permission model (roles ADMIN/HEAD/EMPLOYEE, super admin, departments, department task grants, offer roles, team access) and the lib helpers that enforce it. Use before writing or changing any API route, list filter, dashboard query or UI that decides who sees or can change tasks, offers, users, departments, news or the org chart.
user-invocable: false
---

# TaskFlow access rules

The full description is in `docs/TASK_ACCESS.md` (tasks) and `docs/OFFER_REQUESTS.md` (offers). Read the relevant one before changing behaviour, and update it in the same change.

## Who is who

- **Admin level** = `role === 'ADMIN'` **or** `isSuperAdmin`. Check with `hasAdminAccess(user)` from `lib/admin-access.ts`; never compare `role === 'ADMIN'` alone.
- A super admin keeps their own role (HEAD/EMPLOYEE) and department, so department scopes (`scope=dept|incoming|outgoing`) still apply to them.
- **HEAD**: tasks where `departmentId` or `originDepartmentId` is their department, plus tasks they created, plus the unclaimed pool (`departmentId = null`, no assignee).
- **EMPLOYEE**: tasks assigned to them or created by them. Their new tasks have no assignee: they pick a target department or the "all heads" pool.
- **Department grants** (`UserTaskDepartment`, e.g. a PM): **view only** of tasks whose executor or origin department is granted. Editing and assigning still follow the role.
- Several assignees: `TaskAssignee`, with `Task.assigneeId` mirroring the first. Assigning more than one needs admin level or `canMultiAssign`.

## Use the helpers, not ad-hoc checks

| Need | Helper |
|------|--------|
| Current user for task checks | `await resolveTaskAccessUser(session.user)` (`lib/task-access.ts`): loads grants from the DB |
| Can view / manage / assign / delete one task | `getTaskAccess(user, task)` |
| Task list `where` by role and scope | `buildRoleTaskListFilter({ role, userId, departmentId, scope, grantedDepartmentIds })`: already merges department grants for broad scopes (none / `dept`). Admin level gets no role filter at all. |
| Offers | `resolveOfferAccessUser`, `getOfferAccess`, `offerListScope` (`lib/offer-access.ts`) |
| Team tab / org chart | `resolveTeamAccess`, `canAccessTeamTab`, `buildOrgChartPayload` (`lib/team-access.ts`) |

## Rules that are easy to break

- Role, department, super admin and grants are read **from the DB** on each request (see `auth.ts`). Do not trust stale JWT fields for authorization.
- Every route that returns or changes a task, comment, attachment or offer must check access on **that record**, not only that the user is signed in. Sub-resources (`/api/tasks/[id]/comments`, `/attachments`, `/api/attachments/[id]`, `/api/comments/[id]`) re-check access to the parent task.
- Filters narrow the visible set; they never widen it. A `departmentId` or assignee filter from the query string is intersected with the role filter.
- Admin-only data (passwords and logins in Users, `Department.slackChannelId`, `slackListId`, `forBuyerSlackRouting`, `/api/admin/*`) is omitted from responses for other roles, not just hidden in the UI.
- `/api/v1/*` is for external bots: Bearer token auth (`lib/buyers-slack-auth.ts`), no session.
- Do not notify the user who performed the action (in-app or Slack).
