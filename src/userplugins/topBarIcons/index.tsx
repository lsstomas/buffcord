/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import type { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { addHeaderBarButton, HeaderBarButtonFactory } from "@api/HeaderBar";
import { isPluginEnabled, plugins } from "@api/PluginManager";
import { definePluginSettings } from "@api/Settings";
import ErrorBoundary from "@components/ErrorBoundary";
import { openPluginModal } from "@components/settings";
import { wordsFromCamel, wordsToTitle } from "@utils/text";
import definePlugin, { OptionType, Plugin } from "@utils/types";
import { Menu } from "@webpack/common";
import type { ComponentType } from "react";

import { hasToolbox, HELP, INBOX, Place, placeOf, Places, TOOLBOX } from "./places";

// ── Which icons there are ───────────────────────────────────────────────────

/** SidebarChat keeps its open windows in sync from inside its icon, so the icon has to stay. */
const UNTOUCHED = new Set(["SidebarChat"]);

const isTopBar = ({ name, headerBarButton }: Plugin) => !!headerBarButton && headerBarButton.location !== "channeltoolbar" && !UNTOUCHED.has(name);
const topBarPlugins = () => Object.values(plugins).filter(plugin => isTopBar(plugin) && isPluginEnabled(plugin.name));

/** What the icon does, from the plugin's own Toolbox actions: the first one opens its window. */
function actionOf(plugin: Plugin): [label: string, run: () => void] | null {
    const actions = plugin.toolboxActions;
    if (!actions || typeof actions === "function") return null;
    return (Object.entries(actions)[0] as [string, () => void] | undefined) ?? null;
}

const abilityOf = (id: string) => ({
    canMove: id !== TOOLBOX && !!plugins[id] && !!actionOf(plugins[id]),
    toolboxOn: isPluginEnabled(TOOLBOX)
});

const currentPlace = (id: string, places: Places | undefined) => placeOf(id, places, abilityOf(id));

// ── The bar ─────────────────────────────────────────────────────────────────

const originals = new Map<string, HeaderBarButtonFactory>();
/** Plugins that show no icon now, by their own settings, such as EquiTweaks. */
const blank = new Set<string>();

/** Puts a switch around a plugin's icon. The icon keeps its position, and the plugin doesn't know. */
function manage(plugin: Plugin) {
    const button = plugin.headerBarButton!;
    const { name } = plugin, draw = button.render;
    originals.set(name, draw);

    function Icon() {
        const node = draw();
        if (node) blank.delete(name);
        else blank.add(name);
        return node;
    }
    button.render = function ManagedIcon() {
        const { places } = settings.use(["places"]);
        return currentPlace(name, places) === "bar" ? <Icon /> : null;
    };
    // One that starts later adds the managed icon by itself.
    if (plugin.started) addHeaderBarButton(name, button.render, button.priority);
}

function release(plugin: Plugin) {
    const button = plugin.headerBarButton!;
    button.render = originals.get(plugin.name)!;
    if (plugin.started) addHeaderBarButton(plugin.name, button.render, button.priority);
}

// ── The Toolbox ─────────────────────────────────────────────────────────────

const menuIcons = new Map<string, ComponentType>();

/** The plugin's own icon at the menu's size, the same component on every render. */
function menuIcon({ name, headerBarButton }: Plugin) {
    const Icon = headerBarButton!.icon;
    if (!menuIcons.has(name)) menuIcons.set(name, () => <Icon size="custom" width={18} height={18} color="currentColor" />);
    return menuIcons.get(name);
}

/** The moved icons come first in the Toolbox, one click away. */
const toolboxMenu: NavContextMenuPatchCallback = children => {
    const { places } = settings.use(["places"]);
    const moved = topBarPlugins().filter(plugin => currentPlace(plugin.name, places) === "toolbox");
    children.unshift(
        <Menu.MenuGroup key="vc-top-bar-icons">
            {moved.map(plugin => {
                const [label, run] = actionOf(plugin)!;
                return <Menu.MenuItem key={plugin.name} id={`vc-top-bar-${plugin.name}`} label={label} icon={menuIcon(plugin)} action={() => run()} />;
            })}
            <Menu.MenuItem id="vc-top-bar-choose" key="choose" label="Choose top bar icons" action={() => openPluginModal(plugins.TopBarIcons)} />
        </Menu.MenuGroup>
    );
};

// ── The settings ────────────────────────────────────────────────────────────

const LABELS: Record<Place, string> = { bar: "Top bar", toolbox: "Toolbox", hidden: "Hidden" };

function Row({ id, name, Icon, note }: { id: string; name: string; Icon?: ComponentType<any>; note?: string; }) {
    const { places } = settings.use(["places"]);
    const { canMove, toolboxOn } = abilityOf(id);
    const place = currentPlace(id, places);
    const choices: Place[] = canMove ? ["bar", "toolbox", "hidden"] : ["bar", "hidden"];
    return (
        <li>
            <span className="vc-tbi-icon">{Icon && <Icon size="custom" width={20} height={20} color="currentColor" />}</span>
            <span className="vc-tbi-name">{name}{note && <small>{note}</small>}</span>
            <span className="vc-tbi-choices" role="group" aria-label={name}>
                {choices.map(choice => (
                    <button key={choice} type="button" aria-pressed={place === choice}
                        disabled={choice === "toolbox" && !hasToolbox(places, toolboxOn)}
                        onClick={() => { settings.store.places = { ...settings.store.places, [id]: choice }; }}>
                        {LABELS[choice]}
                    </button>
                ))}
            </span>
        </li>
    );
}

const InboxIcon = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M3 14h5a4 4 0 0 0 8 0h5" /></svg>;
const HelpIcon = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9.5" /><path d="M9.3 9.6a2.8 2.8 0 1 1 3.8 2.6c-.8.3-1.1.8-1.1 1.6M12 17v.1" /></svg>;

const IconList = ErrorBoundary.wrap(function IconList() {
    const { places } = settings.use(["places"]);
    /** In the bar, but its plugin draws nothing. It stays on the list once someone chose a place for it. */
    const isBlank = (name: string) => blank.has(name) && currentPlace(name, places) === "bar";
    const shown = topBarPlugins().filter(({ name }) => !isBlank(name) || places?.[name]);
    return (
        <ul className="vc-tbi-list">
            <Row id={INBOX} name="Inbox" Icon={InboxIcon} note="Discord" />
            <Row id={HELP} name="Help" Icon={HelpIcon} note="Discord" />
            {shown.map(plugin => <Row key={plugin.name} id={plugin.name} name={wordsToTitle(wordsFromCamel(plugin.name))} Icon={plugin.headerBarButton!.icon} note={isBlank(plugin.name) ? "Off in its settings" : undefined} />)}
        </ul>
    );
}, { noop: true });

const settings = definePluginSettings({
    icons: {
        type: OptionType.COMPONENT,
        description: "Where each icon goes",
        component: IconList
    }
}).withPrivateSettings<{ places?: Places; }>();

export default definePlugin({
    name: "TopBarIcons",
    description: "Choose which icons stay in Discord's top bar, which move into the Equicord Toolbox and which hide.",
    authors: [{ name: "Luis", id: 0n }],
    tags: ["Appearance", "Customisation"],
    enabledByDefault: true,
    dependencies: ["HeaderBarAPI"],
    settings,

    patches: [
        {
            find: ".HELP_CLICKED,{highlighted:",
            replacement: {
                match: /return(?=\(0,\i\.jsx\)\(\i\.Anchor,\{href:.{0,250}?\.HELP_CLICKED,\{highlighted:)/,
                replace: "if($self.useHidden(\"discord-help\"))return null;return"
            }
        },
        {
            find: 'location:"inbox-button"',
            replacement: {
                match: /return(?=\(0,\i\.jsx\)\(\i\.\i,\{targetElementRef:.{0,600}?location:"inbox-button")/,
                replace: "if($self.useHidden(\"discord-inbox\"))return null;return"
            }
        }
    ],

    contextMenus: {
        "vc-toolbox": toolboxMenu
    },

    /** Called from Discord's own Help and Inbox buttons. */
    useHidden(id: string) {
        return currentPlace(id, settings.use(["places"]).places) === "hidden";
    },

    start() {
        Object.values(plugins).filter(isTopBar).forEach(manage);
    },

    stop() {
        Object.values(plugins).filter(({ name }) => originals.has(name)).forEach(release);
        originals.clear();
        blank.clear();
    }
});
