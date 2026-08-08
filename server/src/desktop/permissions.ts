import { db } from "../db.js";

export interface AIPermissions {
  readFiles: boolean;
  modifyFiles: boolean;
  runCommands: boolean;
  installPackages: boolean;
  deploy: boolean;
  askBeforeExecution: boolean;
}

const DEFAULT_PERMISSIONS: AIPermissions = {
  readFiles: true,
  modifyFiles: true,
  runCommands: true,
  installPackages: false,
  deploy: false,
  askBeforeExecution: true,
};

function readPermissionsRow(userId: string) {
  return db.prepare("SELECT * FROM desktop_permissions WHERE user_id = ?").get(userId) as {
    read_files: number;
    modify_files: number;
    run_commands: number;
    install_packages: number;
    deploy: number;
    ask_before_execution: number;
  } | undefined;
}

function rowToPermissions(row: NonNullable<ReturnType<typeof readPermissionsRow>>): AIPermissions {
  return {
    readFiles: row.read_files === 1,
    modifyFiles: row.modify_files === 1,
    runCommands: row.run_commands === 1,
    installPackages: row.install_packages === 1,
    deploy: row.deploy === 1,
    askBeforeExecution: row.ask_before_execution === 1,
  };
}

export function getPermissions(userId: string): AIPermissions {
  const row = readPermissionsRow(userId);

  if (!row) {
    savePermissions(userId, DEFAULT_PERMISSIONS);
    return DEFAULT_PERMISSIONS;
  }

  return rowToPermissions(row);
}

export function savePermissions(
  userId: string,
  perms: Partial<AIPermissions>
): AIPermissions {
  const row = readPermissionsRow(userId);
  const existing = row ? rowToPermissions(row) : DEFAULT_PERMISSIONS;
  const merged: AIPermissions = {
    readFiles: perms.readFiles ?? existing.readFiles,
    modifyFiles: perms.modifyFiles ?? existing.modifyFiles,
    runCommands: perms.runCommands ?? existing.runCommands,
    installPackages: perms.installPackages ?? existing.installPackages,
    deploy: perms.deploy ?? existing.deploy,
    askBeforeExecution: perms.askBeforeExecution ?? existing.askBeforeExecution,
  };

  db.prepare(
    `INSERT INTO desktop_permissions (user_id, read_files, modify_files, run_commands, install_packages, deploy, ask_before_execution)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       read_files = excluded.read_files,
       modify_files = excluded.modify_files,
       run_commands = excluded.run_commands,
       install_packages = excluded.install_packages,
       deploy = excluded.deploy,
       ask_before_execution = excluded.ask_before_execution,
       updated_at = datetime('now')`
  ).run(
    userId,
    merged.readFiles ? 1 : 0,
    merged.modifyFiles ? 1 : 0,
    merged.runCommands ? 1 : 0,
    merged.installPackages ? 1 : 0,
    merged.deploy ? 1 : 0,
    merged.askBeforeExecution ? 1 : 0
  );
  return merged;
}

export const ALLOWED_COMMANDS = ["npm", "pnpm", "yarn", "git", "docker", "python", "cargo", "go", "node"];

export function validateCommand(command: string, perms: AIPermissions): { allowed: boolean; reason?: string } {
  if (!perms.runCommands) return { allowed: false, reason: "Run commands permission disabled" };

  const bin = command.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  const allowed = ALLOWED_COMMANDS.some((c) => bin === c || bin.endsWith(`/${c}`));
  if (!allowed) return { allowed: false, reason: `Command not in allowlist: ${bin}` };

  if ((bin === "npm" || bin === "pnpm" || bin === "yarn") && command.includes("install") && !perms.installPackages) {
    return { allowed: false, reason: "Install packages permission disabled" };
  }

  return { allowed: true };
}
