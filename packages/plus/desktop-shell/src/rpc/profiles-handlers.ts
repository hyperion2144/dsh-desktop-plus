// Profile 组命令的壳侧实现。plus 只跑默认 profile（多 profile 已移除）：
// 端口表只报默认 profile 的真值——页面口是壳分配的（仅展示），lane 口可改、重启生效。
import type { RpcHandlers } from './types.ts'

export interface ProfilesRpcDeps {
	/** 默认 profile 的真实状态。 */
	profiles: () => Array<{ profile: string; pagePort: number | null; lanePort: number; running: boolean }>
}

export function createProfilesRpcHandlers(deps: ProfilesRpcDeps): RpcHandlers {
	return {
		// 契约 list_profile_ports 返回 ProfilePortRow[]：只有默认 profile 一行，页面口/运行态给真值；
		// lane 口显式覆盖优先，未覆盖的由壳自动分配并持久化。
		list_profile_ports: () => deps.profiles().map((row) => ({
			profile: row.profile,
			page_port: row.pagePort,
			lane_port: row.lanePort,
			running: row.running,
		})),
	}
}
