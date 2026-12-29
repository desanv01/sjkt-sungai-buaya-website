# Local school server controls

On the provisioned Windows review laptop, open **School server.cmd** in the private operations folder. The menu starts by listing the controls. Closing the window leaves the service in its current state. The visitor site and staff editor remain local to this computer. There is no web control panel for administrative commands.

- **1** checks the site and its dependencies. **5** provides detailed checks. **6** shows when Windows last ran the task and the next scheduled time.
- **2** resumes normal service after an intentional pause. **3** restarts the school application. **4** pauses it until an operator starts it again. Save all work first. The menu asks for a typed confirmation before pausing or restarting.
- **7** shows the most recent backup decision, **8** requests a backup when idle, and **9** verifies the latest authenticated set. A backup may be deferred if someone is editing, a session is still open, an upload is pending or storage is low.
- **0** closes the menu. If an operator pause or maintenance hold is in place, respect it. Review the service diagnostics and contact the operator instead of trying to remove state files.

The menu uses the provisioned private profile and pinned runtime. Development and migration operators should use [the laptop runbook](README.md), [recovery instructions](RECOVERY.md) and [transfer checklist](PORTABILITY.md). Configuration, keys, manifests, recordings and private profiles must remain outside public history.
