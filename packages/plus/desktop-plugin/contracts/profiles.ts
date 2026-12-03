/**
 * profile 命令（contract 中间层）。
 * 端口表。
 */

/** list_profile_ports 的一行：页面口（壳随机分配，仅展示）/ 远程访问 lane 口（可改，重启生效）。 */
export interface ProfilePortRow {
  profile: string
  page_port: number | null
  lane_port: number
  running: boolean
}

export interface ProfileCommands {
  /** 端口表：只有默认 profile 一行（多 profile 已移除）。 */
  list_profile_ports: {
    args: {}
    result: ProfilePortRow[]
  }
}
