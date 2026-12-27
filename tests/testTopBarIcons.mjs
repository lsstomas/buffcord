/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { build } from "esbuild";
import ts from "typescript";

const path = name => fileURLToPath(new URL(`../src/userplugins/topBarIcons/${name}`, import.meta.url));

// Where an icon goes.
{
    const { outputFiles } = await build({ entryPoints: [path("places.ts")], bundle: true, write: false, format: "cjs" });
    const module = { exports: {} };
    new Function("module", "exports", outputFiles[0].text)(module, module.exports);
    const { placeOf } = module.exports;

    const able = { canMove: true, toolboxOn: true };
    assert.equal(placeOf("GoLiveBypass", undefined, able), "bar");
    assert.equal(placeOf("MessageLoggerEnhanced", undefined, able), "toolbox");
    assert.equal(placeOf("discord-help", {}, { canMove: false, toolboxOn: true }), "hidden");
    assert.equal(placeOf("discord-inbox", {}, { canMove: false, toolboxOn: true }), "bar");
    assert.equal(placeOf("MessageLoggerEnhanced", { MessageLoggerEnhanced: "bar" }, able), "bar", "A choice wins over the default");
    assert.equal(placeOf("discord-help", { "discord-help": "elsewhere" }, able), "hidden", "A broken setting falls back to the default");

    const moved = { GoLiveBypass: "toolbox" };
    assert.equal(placeOf("GoLiveBypass", moved, able), "toolbox");
    assert.equal(placeOf("GoLiveBypass", moved, { canMove: true, toolboxOn: false }), "bar", "Without the Toolbox the icon comes back");
    assert.equal(placeOf("GoLiveBypass", { ...moved, EquicordToolbox: "hidden" }, able), "bar", "So it does while the Toolbox's icon is hidden");
    assert.equal(placeOf("GoLiveBypass", moved, { canMove: false, toolboxOn: true }), "bar", "One the Toolbox can't open stays");
    assert.equal(placeOf("GoLiveBypass", { GoLiveBypass: "hidden" }, { canMove: true, toolboxOn: false }), "hidden");
}

// The patches, on Discord's own code of 2026-12-27.
{
    const source = ts.createSourceFile("index.tsx", readFileSync(path("index.tsx"), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const plugin = source.statements.find(ts.isExportAssignment).expression.arguments[0];
    const patches = vm.runInNewContext(plugin.properties.find(property => property.name?.getText(source) === "patches").initializer.getText(source));
    const canonical = regex => new RegExp(regex.source.replaceAll(String.raw`\i`, String.raw`(?:[A-Za-z_$][\w$]*)`), regex.flags);

    const help = 'function am(e){let{focusSectionProps:t}=e,n=(0,eA.bG)([eV.default],()=>eV.default.getCurrentUser()),i=(0,ap.mv)(n);return(0,D.jsx)(eS.Anchor,{href:tw.C,target:"_blank",tabIndex:-1,children:(0,D.jsx)(rV.A,{color:i?ah.A.unsafe_rawColors.GREEN_360.css:"currentColor",onClick:()=>K.default.track(V.HAw.HELP_CLICKED,{highlighted:i}),icon:aI.CircleQuestionIcon,tooltip:tR.intl.string(tR.t["cqEoj/"]),...t})})}';
    const inbox = 'function az(e){let{onOpen:t,onClose:n,"data-jump-section":i}=e,r=em.useRef(null),a=em.useRef(null),s=(0,aK.KC)(),l=em.useCallback(()=>{(0,aK.Vc)(),t?.()},[t]);return(0,D.jsx)(aY.U,{targetElementRef:r,onOpen:l,onClose:n,popoutPosition:"bottom",popoutAlign:"right",children:(e,t,n,l)=>(0,D.jsxs)("div",{className:a$.P0,children:[(0,D.jsx)("div",{className:t_()(a$.U6,{[a$.zt]:s}),children:(0,D.jsx)(rV.A,{...n,icon:aV.InboxIcon,tooltip:tR.intl.string(tR.t.GSmTKJ),onClick:e,showBadge:l,selected:t,"data-jump-section":i,ref:r})}),(0,D.jsx)("span",{className:a$.zV,ref:a,"aria-hidden":!0}),(0,D.jsx)(aW,{location:"inbox-button",targetElementRef:r}),(0,D.jsx)(aK.$n,{anchorRef:a})]})})}';

    // Both live in one module, so each patch has to hit its own button and nothing else.
    const module = `${help}${inbox}`;
    let code = module;
    for (const { find, replacement } of patches) {
        assert.ok(module.includes(find), find);
        const next = code.replace(canonical(replacement.match), replacement.replace.replaceAll("$self", "self"));
        assert.notEqual(next, code, `${find} matched nothing`);
        code = next;
    }
    new vm.Script(code);
    assert.ok(code.includes('i=(0,ap.mv)(n);if(self.useHidden("discord-help"))return null;return(0,D.jsx)(eS.Anchor'));
    assert.ok(code.includes('[t]);if(self.useHidden("discord-inbox"))return null;return(0,D.jsx)(aY.U'));
}

console.log("TopBarIcons tests passed");
