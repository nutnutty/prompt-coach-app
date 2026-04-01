import { SqlClient } from '@/lib/neon'
import { WorkspaceRole } from '@/lib/db-types'

const MANAGER_ROLES: WorkspaceRole[] = ['owner', 'admin']
const EDITOR_ROLES: WorkspaceRole[] = ['owner', 'admin', 'editor']

export async function getWorkspaceRole(sql: SqlClient, workspaceId: string, userId: string): Promise<WorkspaceRole | null> {
  const rows = await sql<{ role: WorkspaceRole }[]>`
    SELECT role
    FROM workspace_members
    WHERE workspace_id = ${workspaceId}
      AND user_id = ${userId}
    LIMIT 1
  `
  return rows[0]?.role || null
}

export async function isWorkspaceMember(sql: SqlClient, workspaceId: string, userId: string): Promise<boolean> {
  return Boolean(await getWorkspaceRole(sql, workspaceId, userId))
}

export async function isWorkspaceManager(sql: SqlClient, workspaceId: string, userId: string): Promise<boolean> {
  const role = await getWorkspaceRole(sql, workspaceId, userId)
  return Boolean(role && MANAGER_ROLES.includes(role))
}

export async function isWorkspaceEditor(sql: SqlClient, workspaceId: string, userId: string): Promise<boolean> {
  const role = await getWorkspaceRole(sql, workspaceId, userId)
  return Boolean(role && EDITOR_ROLES.includes(role))
}

export async function canUserEditPrompt(sql: SqlClient, promptId: string, userId: string): Promise<boolean> {
  const rows = await sql<{ can_edit: boolean }[]>`
    SELECT EXISTS (
      SELECT 1
      FROM saved_prompts sp
      WHERE sp.id = ${promptId}
        AND sp.deleted_at IS NULL
        AND (
          sp.owner_user_id = ${userId}
          OR (
            sp.visibility = 'workspace'
            AND EXISTS (
              SELECT 1
              FROM workspace_members wm
              WHERE wm.workspace_id = sp.workspace_id
                AND wm.user_id = ${userId}
                AND wm.role IN ('owner', 'admin', 'editor')
            )
          )
          OR EXISTS (
            SELECT 1
            FROM prompt_permissions pp
            WHERE pp.prompt_id = sp.id
              AND pp.revoked_at IS NULL
              AND pp.permission = 'edit'
              AND (
                (pp.subject_type = 'user' AND pp.subject_user_id = ${userId})
                OR (
                  pp.subject_type = 'workspace'
                  AND EXISTS (
                    SELECT 1
                    FROM workspace_members wm2
                    WHERE wm2.workspace_id = pp.subject_workspace_id
                      AND wm2.user_id = ${userId}
                  )
                )
              )
          )
        )
    ) AS can_edit
  `
  return Boolean(rows[0]?.can_edit)
}

export async function canUserViewPrompt(sql: SqlClient, promptId: string, userId: string): Promise<boolean> {
  const rows = await sql<{ can_view: boolean }[]>`
    SELECT EXISTS (
      SELECT 1
      FROM saved_prompts sp
      WHERE sp.id = ${promptId}
        AND sp.deleted_at IS NULL
        AND (
          sp.owner_user_id = ${userId}
          OR (sp.visibility = 'workspace' AND EXISTS (
            SELECT 1 FROM workspace_members wm
            WHERE wm.workspace_id = sp.workspace_id AND wm.user_id = ${userId}
          ))
          OR EXISTS (
            SELECT 1
            FROM prompt_permissions pp
            WHERE pp.prompt_id = sp.id
              AND pp.revoked_at IS NULL
              AND (
                (pp.subject_type = 'user' AND pp.subject_user_id = ${userId})
                OR (
                  pp.subject_type = 'workspace'
                  AND EXISTS (
                    SELECT 1
                    FROM workspace_members wm2
                    WHERE wm2.workspace_id = pp.subject_workspace_id
                      AND wm2.user_id = ${userId}
                  )
                )
              )
          )
        )
    ) AS can_view
  `
  return Boolean(rows[0]?.can_view)
}
