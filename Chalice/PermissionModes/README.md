> This is a chalice package, check out github.com/leolastforce/Chalice

> This is a fork of wynainfo/pi-permission-modes madea for the chalice ecosystem, go check out the original repo!

Permission Modes:
  - **Build** - The agent has full permissions inside a sandbox in the current directory.
  - **Plan** - The agent defines a plan and prompts you to accept the plan after you review it, you can then accept the plan for the agent to execute.
  - **Ask** - Asks you to confirm each bash command, edit, and write. Approved in-project bash runs inside the sandbox.
  - **YOLO** - The agent has no restrictions at all, it's build mode except it can access exterior directories without restrictions. "fuck it we ball"