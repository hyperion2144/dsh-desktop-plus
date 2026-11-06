import { Menu, Tray, type MenuItemConstructorOptions, type NativeImage } from 'electron'
import {
  dispatchApplicationClick,
  trayMenuOrder,
  dispatchProfileClick,
  resolveTrayClick,
  type TrayProfileActions,
  type TrayWindowState,
} from './menu-model.ts'

/** one profile row as the tray renders it. */
export type ProfileTrayRow = {
  name: string
  running: boolean
  /** 宿主/页面端口，运行中才有；拿不到就不显示。 */
  port?: number | null
  /** 远程 profile：入口来自远程访问插件已配对的主机（remote-hosts.json），重启经 lane 代理下发。 */
  remote?: boolean
}

/** sources the tray reads on every refresh; all getters re-read live state. */
export type ProfileTrayDeps = {
  /** absolute path of the tray icon image. */
  /** 托盘图标：路径或已处理好的 nativeImage（macOS 传模板图，避免放大发糊）。 */
  icon: string | NativeImage
  /** ordered live profile entries: name, running flag, port, remote marker. */
  getStates: () => ProfileTrayRow[]
  /** live window facts for one profile; missing profile reads as hidden. */
  getWindowState: (name: string) => TrayWindowState
  /** localized labels. */
  labels: {
    restartApp: string
    quitApp: string
    /** 窗口可见时菜单项写「隐藏」，不可见时写「显示」。 */
    show: string
    hide: string
    restart: string
    restartRemote: string
    quit: string
    startProfile: string
  }
  /** injected click operations. */
  actions: TrayProfileActions
  /** 托盘左键行为：show-hide=切默认 profile 窗口；menu=弹菜单（默认）。设置里可改并持久化。 */
  clickBehavior?: (() => 'show-hide' | 'menu') | undefined
  /** 左键切窗口时的目标 profile（默认 desktop）。 */
  clickTargetProfile?: (() => string) | undefined
  /** 动作完成后重建菜单（隐藏/显示后文案要翻转）。 */
  onAfterAction?: (() => void) | undefined
  /** 应用级条目（状态/更新/命令等，与官方应用菜单对齐）：由壳提供，托盘只负责排在窗口条目之后。 */
  extraItems?: (() => MenuItemConstructorOptions[]) | undefined
}

/** live handle of the plus profile tray. */
export type ProfileTray = {
  /** rebuilds the menu from current state without recreating the Tray. */
  refresh: () => void
  /** removes the tray icon; safe to call again. */
  destroy: () => void
}

/**
 * Creates the plus tray.
 *
 * 一级菜单拍平，没有「Profile 管理」这一层（多 profile 已移除）：最上面是主窗口的三个动作
 * （启动或显示/隐藏、重启、退出），远端设备的窗口各占一个一级子菜单（标「远程 ·」，动作相同，
 * 重启就是「重启远程桌面」），然后是应用级条目与应用级的重启/退出。
 *
 * @param deps icon, live state getters, localized labels, and click actions.
 * @returns the tray handle; `refresh` re-reads state on every call.
 */
export function createProfileTray(deps: ProfileTrayDeps): ProfileTray {
  const tray = new Tray(deps.icon)
  tray.setToolTip('DSH Desktop Plus')
  const build = (): void => {
    // 一个窗口条目的动作：启动或显示/隐藏；远端设备窗口另有「重启远程桌面」（重启的是对方机器）与退出。
    // 主窗口只留这一条：单 profile 下它的重启与退出都走应用级那两条，不在一级菜单重复摆一遍。
    const windowActions = (state: ProfileTrayRow): MenuItemConstructorOptions[] => {
      // 菜单项文案就是这次点击的语义：写「隐藏」就隐藏，写「显示」就显示/聚焦。
      // 旧写法在点击时再按现场聚焦状态重新判定，窗口在菜单弹出的瞬间失焦，
      // 就会变成「点了隐藏却只是聚焦」——文案与实际行为对不上。
      // 远程未开窗与本地未运行同义：菜单项是「启动」；开着窗口才切「显示/隐藏」。
      const visible = deps.getWindowState(state.name).visible
      const primary: MenuItemConstructorOptions = !state.running || (state.remote === true && !visible)
        ? {
          label: deps.labels.startProfile,
          click: () => { deps.actions.startProfile(state.name); deps.onAfterAction?.() },
        }
        : {
          label: visible ? deps.labels.hide : deps.labels.show,
          click: () => {
            if (visible) deps.actions.hide(state.name)
            else deps.actions.showOrFocus(state.name)
            deps.onAfterAction?.()
          },
        }
      const quit: MenuItemConstructorOptions = {
        label: deps.labels.quit,
        enabled: state.running,
        click: () => { dispatchProfileClick(state.name, 'quit', deps.getWindowState(state.name), deps.actions) },
      }
      if (state.remote !== true) return [primary]
      return [
        primary,
        {
          label: deps.labels.restartRemote,
          enabled: state.running,
          click: () => { dispatchProfileClick(state.name, 'restart', deps.getWindowState(state.name), deps.actions) },
        },
        quit,
      ]
    }
    const states = deps.getStates()
    // 本地只有默认 profile：它的动作直接摆在一级菜单最上面，不套「Profile 管理」。
    const windowItems: MenuItemConstructorOptions[] = states.filter((state) => state.remote !== true).flatMap(windowActions)
    // 远端设备的窗口各占一个一级子菜单（标「远程 ·」）。
    windowItems.push(...states.filter((state) => state.remote === true).map((state) => {
      const suffix = state.running ? (state.port == null ? '' : ` · ${String(state.port)}`) : '（未运行）'
      return { label: `远程 · ${state.name}${suffix}`, submenu: windowActions(state) }
    }))
    // 应用级条目由壳提供（状态/更新/注册命令/开发者工具）：托盘只负责摆位置，不实现它们。
    const applicationItems: MenuItemConstructorOptions[] = deps.extraItems?.() ?? []
    const template: MenuItemConstructorOptions[] = trayMenuOrder({ applicationItemCount: applicationItems.length })
      .flatMap((slot): MenuItemConstructorOptions[] => {
        switch (slot) {
          case 'windows': return windowItems
          case 'application': return applicationItems
          case 'separator': return [{ type: 'separator' }]
          case 'restart-app': return [{ label: deps.labels.restartApp, click: () => { dispatchApplicationClick('restart-app', deps.actions) } }]
          case 'quit-app': return [{ label: deps.labels.quitApp, click: () => { dispatchApplicationClick('quit-app', deps.actions) } }]
        }
      })
    const menu = Menu.buildFromTemplate(template)
    // 左键行为交给设置：show-hide 时左键切窗口、菜单挂右键；menu 时就保持系统默认。
    if (deps.clickBehavior?.() === 'show-hide') {
      tray.setContextMenu(null)
      tray.removeAllListeners('right-click')
      tray.on('right-click', () => { tray.popUpContextMenu(menu) })
    } else {
      tray.removeAllListeners('right-click')
      tray.setContextMenu(menu)
    }
  }
  // 左键：show-hide 才接管，否则交回系统（带 ContextMenu 时系统自己弹）。
  // 有可见桌面窗口 → 全部隐藏；否则全部还原并聚焦主窗口。对话框不参与。
  tray.on('click', () => {
    if (deps.clickBehavior?.() !== 'show-hide') return
    const states = deps.getStates().map((state) => ({ name: state.name, window: deps.getWindowState(state.name) }))
    const click = resolveTrayClick(states, deps.clickTargetProfile?.() ?? states[0]?.name)
    for (const name of click.names) {
      if (click.action === 'hide') deps.actions.hide(name)
      else deps.actions.showOrFocus(name)
    }
    if (click.focus !== undefined) deps.actions.showOrFocus(click.focus)
  })
  build()
  return {
    refresh: build,
    destroy: () => { tray.destroy() },
  }
}
