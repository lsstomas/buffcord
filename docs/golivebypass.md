# GoLiveBypass local revisions

What this bundle changed on top of [GoLiveBypass](https://github.com/bezumiya/GoLiveBypass), oldest first. How to use the plugin is in the [README](../README.md#go-live).

Local revision `2.0.13-improvements.1` reads Windows service state without relying on English field labels and uses CIM for the service configuration. It waits for a graceful service stop before trying to terminate remaining owned processes. New routes get up to eight startup probes, and probe failures include HTTP status, country or a network error in the local log. The dedicated probe session closes old connections after a tunnel starts.

Local revision `2.0.13-improvements.2` brings the VPN layer up to upstream 2.0.21: the Proton helper that Proton still accepts, WireSock 3.8.2.1 (attachments no longer vanish on routes that fragment packets) and retries on a failed WireSock download. The first Go Live after updating replaces WireSock, so Windows asks for permission once.

Local revision `2.0.13-improvements.3` merges all upstream GoLiveBypass files to 2.0.22 while keeping the Go Live switch and top-bar panel. On Windows, the WireSock service now reads a protected profile copy in `%ProgramData%\GoLiveBypass` (cleaned up on Proton sign-out), rejects user-writable SDK installs and WireGuard hook directives, handles UAC cancellations and typographic apostrophes in paths cleanly, and runs WireSock checks off Discord's main thread. It also warns if Discord was reloaded without a full restart, adds the option to avoid free Mexico routes, and brings in upstream's Linux and Flatpak fixes. The first Go Live after updating migrates the service profile to ProgramData, so Windows asks for permission once.

Local revision `2.0.13-improvements.4` removes the plugin's own updater from the panel's **Advanced** tab and keeps it off: ImprovementsUpdater brings new GoLiveBypass releases through a port, which keeps these changes, while the plugin's updater would download upstream's files over them.

Local revision `2.0.13-improvements.5` keeps the current route while **Optimize** tests routes on Windows, as Linux already did: Discord keeps its calls and streams during the two minutes, and switches to the new route only at the end. A test that fails or is cancelled leaves the route as it was.

Local revision `2.0.13-improvements.6` brings the plugin up to upstream 2.0.24. On Windows, the Proton helper is the new one, which recovers from a corrupted saved session by itself when you sign in again. On Linux, turning the bypass on works again in recent clients, such as Vesktop 1.7.3, that block the password prompt, and on systems where AppArmor blocks WireGuard's `wg` tool.
