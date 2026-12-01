# Third-Party Open-Source Licenses

LexDesk bundles the following MIT-licensed and GPL-3.0-compatible open-source graphics engines locally in `app/vendor/` and `app/`:

1. **Deskland Open-Source Core & Reference Scenes (`flat.html`, `meadow.html`, `share.js`, `beach-palms.js`, `meadow-cat.js`, `meadow-boy.js`)**
   - Copyright (C) 2026 Deskland authors (modified and extended in 2026 for LexDesk)
   - Upstream: https://github.com/BLEZZ0102/Deskland
   - License: GNU General Public License v3.0 (`GPL-3.0`)

2. **Microsoft Edge WebView2 SDK (`Microsoft.Web.WebView2` `1.0.4191.47`)**
   - Downloaded at build time from NuGet by `host/build.ps1` (SDK binaries are not stored in the Git repository)
   - Package & License Info: https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4191.47
   - Documentation: https://learn.microsoft.com/microsoft-edge/webview2/
   - Retains Microsoft's respective license terms (not altered by GPL-3.0)

3. **WebGL Fluid Simulation (`app/vendor/webgl-fluid/`)**
   - Copyright (c) 2017 Pavel Dobryakov
   - Upstream: https://github.com/PavelDoGreat/WebGL-Fluid-Simulation
   - License: MIT License

4. **Vanta.js Animated 3D Backgrounds (`app/vendor/vanta/vanta.*.min.js`)**
   - Copyright (c) 2018-2023 Teng Bao (`tengbao`)
   - Upstream: https://github.com/tengbao/vanta
   - License: MIT License

5. **Three.js r134 (`app/vendor/vanta/three.min.js`)**
   - Copyright (c) 2010-2021 Three.js authors (https://threejs.org/)
   - Upstream: https://github.com/mrdoob/three.js
   - License: MIT License

---

## MIT License Text (Applies to WebGL Fluid Simulation, Vanta.js, and Three.js)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
