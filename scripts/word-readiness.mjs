import { spawnSync } from "node:child_process";

export function hasWordConverter(run = spawnSync) {
  return ["libreoffice", "soffice"].some((command) =>
    run(command, ["--version"], { stdio: "ignore", timeout: 5000, windowsHide: true }).status === 0,
  );
}
