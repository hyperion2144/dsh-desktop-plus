/** Tray menu: the per-profile primary entry follows the window's live visibility. */

import { describe, expect, it, vi } from 'vitest'

const electron = vi.hoisted(() => {
	const built: { template: unknown[] }[] = []
	const constructed: unknown[] = []
	const tray = {
		setToolTip: vi.fn(),
		setContextMenu: vi.fn(),
		removeAllListeners: vi.fn(),
		on: vi.fn(),
		popUpContextMenu: vi.fn(),
		destroy: vi.fn(),
	}
	class Tray {
		constructor(icon: unknown) {
			constructed.push(icon)
			return tray as unknown as Tray
		}
	}
	const Menu = {
		buildFromTemplate: (template: unknown[]): { template: unknown[] } => {
			const menu = { template }
			built.push(menu)
			return menu
		},
	}
	return { built, constructed, tray, Tray, Menu }
})

vi.mock('electron', () => ({ Tray: electron.Tray, Menu: electron.Menu }))

import { createProfileTray } from '../src/tray/profile-tray.ts'

type MenuItem = { label?: string, submenu?: MenuItem[], click?: () => void }

/** The live window fact the menu renders from; tests mutate it to model hide/minimize. */
const state = { visible: true, focused: false }

function deps() {
	const actions = {
		showOrFocus: vi.fn(),
		startProfile: vi.fn(),
		hide: vi.fn(),
		restart: vi.fn(),
		quit: vi.fn(),
		restartApp: vi.fn(),
		quitApp: vi.fn(),
	}
	const trayDeps = {
		icon: 'icon.png',
		getStates: () => [{ name: 'work', running: true }],
		getWindowState: () => ({ ...state }),
		labels: {
			restartApp: 'Restart app',
			quitApp: 'Quit app',
			show: 'Show',
			hide: 'Hide',
			restart: 'Restart',
			restartRemote: 'Restart remote',
			quit: 'Quit',
			startProfile: 'Start',
		},
		actions,
		clickBehavior: () => 'menu' as const,
	}
	return { actions, trayDeps }
}

/** The main window's primary entry of the most recently built menu (the first top-level item). */
function primary(): MenuItem {
	const template = electron.built.at(-1)!.template as MenuItem[]
	return template[0]!
}

describe('profile tray menu', () => {
	it('renders hide while the window is visible and hides on click', () => {
		state.visible = true
		const { actions, trayDeps } = deps()
		createProfileTray(trayDeps)
		expect(primary().label).toBe('Hide')
		primary().click!()
		expect(actions.hide).toHaveBeenCalledWith('work')
	})

	it('flattens the menu: the main window has no restart entry and each remote window keeps its own submenu', () => {
		state.visible = true
		const { trayDeps } = deps()
		createProfileTray({
			...trayDeps,
			getStates: () => [{ name: 'desktop', running: true }, { name: 'remote-remote-example', running: true, port: 8443, remote: true }],
		})
		const template = electron.built.at(-1)!.template as MenuItem[]
		const labels = template.map((item) => item.label)
		// 主窗口：只剩显示/隐藏；重启与退出都走应用级那两条，不重复摆。
		expect(labels.slice(0, 1)).toEqual(['Hide'])
		expect(labels).not.toContain('Restart')
		expect(labels).not.toContain('Quit')
		expect(labels).toContain('Restart app')
		expect(labels).toContain('Quit app')
		// 远端设备窗口：一个一级子菜单，「重启远程桌面」重启的是对方机器。
		const remote = template.find((item) => item.label?.startsWith('远程 · remote-remote-example'))!
		expect(remote.submenu!.map((item) => item.label)).toEqual(['Hide', 'Restart remote', 'Quit'])
	})

	it('renders show after the window hid and refresh rebuilds the menu', () => {
		state.visible = true
		const { actions, trayDeps } = deps()
		const tray = createProfileTray(trayDeps)
		expect(primary().label).toBe('Hide')

		// The window hid itself (close→hide): nothing about the menu changed yet.
		state.visible = false
		expect(primary().label).toBe('Hide')

		// The visibility observer refreshes the tray; the entry now matches the window.
		tray.refresh()
		expect(primary().label).toBe('Show')
		primary().click!()
		expect(actions.showOrFocus).toHaveBeenCalledWith('work')
		expect(actions.hide).not.toHaveBeenCalled()
	})

	it('keeps one Tray instance and only rebuilds its menu', () => {
		state.visible = true
		const { trayDeps } = deps()
		const before = electron.constructed.length
		const tray = createProfileTray(trayDeps)
		const builds = electron.built.length
		tray.refresh()
		tray.refresh()
		expect(electron.constructed.length).toBe(before + 1)
		expect(electron.built.length).toBe(builds + 2)
	})
})

describe('tray left click', () => {
	/** The click handler the tray registered, as the OS would invoke it. */
	function clickHandler(): () => void {
		const calls = electron.tray.on.mock.calls.filter(([event]) => event === 'click')
		expect(calls.length).toBeGreaterThan(0)
		// The tray mock is shared across cases; the newest registration is this tray's.
		return calls.at(-1)![1] as () => void
	}

	it('hides every visible window when the target is already focused', () => {
		state.visible = true
		state.focused = true
		const { actions, trayDeps } = deps()
		createProfileTray({
			...trayDeps, clickBehavior: () => 'show-hide' as const,
			getStates: () => [{ name: 'work', running: true }, { name: 'play', running: true }]
		})
		clickHandler()()
		expect(actions.hide).toHaveBeenCalledWith('work')
		expect(actions.hide).toHaveBeenCalledWith('play')
		expect(actions.showOrFocus).not.toHaveBeenCalled()
	})

	it('focuses a visible window that lost focus instead of hiding it', () => {
		// The user is in another app: the window is on screen but not focused.
		state.visible = true
		state.focused = false
		const { actions, trayDeps } = deps()
		createProfileTray({
			...trayDeps, clickBehavior: () => 'show-hide' as const,
			clickTargetProfile: () => 'work',
			getStates: () => [{ name: 'work', running: true }]
		})
		clickHandler()()
		expect(actions.showOrFocus).toHaveBeenCalledWith('work')
		expect(actions.hide).not.toHaveBeenCalled()
	})

	it('restores every window and focuses the target when none is visible', () => {
		state.visible = false
		const { actions, trayDeps } = deps()
		createProfileTray({
			...trayDeps, clickBehavior: () => 'show-hide' as const,
			clickTargetProfile: () => 'work',
			getStates: () => [{ name: 'work', running: true }, { name: 'play', running: true }]
		})
		clickHandler()()
		expect(actions.showOrFocus).toHaveBeenCalledWith('work')
		expect(actions.showOrFocus).toHaveBeenCalledWith('play')
		expect(actions.hide).not.toHaveBeenCalled()
	})

	it('leaves the click to the system menu when the behavior is menu', () => {
		state.visible = true
		const { actions, trayDeps } = deps()
		createProfileTray(trayDeps)
		clickHandler()()
		expect(actions.hide).not.toHaveBeenCalled()
		expect(actions.showOrFocus).not.toHaveBeenCalled()
	})
})
