# datascicmucli

Command line tools of the Data Science Research Center (DSRC), Faculty of Science, Chiang Mai University.

The package installs one command, `dsrc`. It works with the DSRC project tracker: push code, open and review pull requests, and report progress without leaving the terminal. The same command is also available under the full name `datascicmucli`.

## Requirements

- [Node.js](https://nodejs.org) 18 or newer
- [git](https://git-scm.com)
- A network that can reach the DSRC project tracker, such as the university network or its VPN

## Install

```bash
npm install -g datascicmucli
dsrc login
```

`dsrc login` opens your browser. Check that the code matches the one in your terminal, then approve. You never type a password in the terminal.

```text
  Sign in to the DSRC project tracker

  1. Open this link  http://10.4.14.80:30006/projecttracker/cli/connect?code=G4ZN-KG97
  2. Check that the page shows this code

  ╭───────────────╮
  │   G4ZN-KG97   │
  ╰───────────────╯

  3. Approve it in the browser
```

If you installed the earlier package, remove it first, because both provide the `dsrc` command:

```bash
npm uninstall -g @datascicmucli/projecttracker
```

## Quick start

```bash
dsrc projects                     # list your projects and their codes
dsrc clone P69-001                # download the code
cd P69-001
dsrc switch -c feat/chart         # create a branch
dsrc commit -m "Add result chart" # commit every changed file
dsrc push
dsrc pr create -t "Add result chart"
```

Already have a folder with your work? Link it to a project instead of cloning:

```bash
cd my-work
dsrc link P69-001
dsrc commit -m "First version"
dsrc push
```

`dsrc status` shows where you are and what to do next:

```text
  ◆ P69-001 → feat/chart  ↑ 1 to push

  Changed files  2
    M  src/model.py
    ?  notes.txt

    Next: dsrc commit -m "message"
```

## Commands

Run `dsrc` to see every command, or add `--help` to one, for example `dsrc pr create --help`.

### Account

| Command | What it does |
|---|---|
| `dsrc login` | Sign in through the browser |
| `dsrc whoami` | Show the signed-in account |
| `dsrc logout` | Sign out and revoke access |

### Projects

| Command | What it does |
|---|---|
| `dsrc projects` | List your projects |
| `dsrc clone [code] [folder]` | Download a project. Without a code, choose from a list |
| `dsrc link [code]` | Connect the current folder to a project. Without a code, choose from a list |
| `dsrc open` | Open the project page in the browser |

### Code

| Command | What it does |
|---|---|
| `dsrc status` | Show the branch, changed files and the next step |
| `dsrc commit -m "message" [files]` | Commit the given files, or every changed file. If you staged files with `dsrc add`, only those are committed |
| `dsrc push` | Send commits to the server |
| `dsrc pull [branch]` | Get the latest commits, or merge another branch into this one |
| `dsrc switch -c <name>` | Create a branch and switch to it |
| `dsrc switch <name>` | Switch to a branch |

`add`, `branch`, `checkout`, `diff`, `fetch`, `log`, `merge`, `rebase`, `reset`, `restore`, `show`, `stash` and `tag` work the same as in git.

### Pull requests

`[number]` is optional. Without it, the command uses the open pull request of the current branch. `checkout` and `reopen` always need a number.

| Command | What it does |
|---|---|
| `dsrc pr create [-t title] [-b body] [--base main]` | Push the branch and open a pull request |
| `dsrc pr list [--all]` | List open pull requests, or all of them |
| `dsrc pr view [number]` | Show details, comments and merge status |
| `dsrc pr diff [number]` | Show the changes |
| `dsrc pr checkout <number>` | Get the branch to try it locally |
| `dsrc pr comment [number] -m "text"` | Add a comment |
| `dsrc pr review [number] --approve` | Approve |
| `dsrc pr review [number] --changes -m "text"` | Request changes |
| `dsrc pr merge [number] [--squash] [--keep-branch]` | Merge |
| `dsrc pr close [number]` | Close without merging |
| `dsrc pr reopen <number>` | Reopen |

### Tasks and progress reports

| Command | What it does |
|---|---|
| `dsrc task list [--all] [--mine]` | List tasks and their IDs |
| `dsrc task add "title" [--mine] [--due 2027-01-31]` | Add a task |
| `dsrc task start <id>` | Mark as in progress |
| `dsrc task done <id>` | Mark as done |
| `dsrc task block <id>` | Mark as blocked |
| `dsrc update -m "what you did"` | Post a progress report |

Options for `dsrc update`: `--next "next steps"`, `--blockers "problems"`, `--status ok|risk|blocked`, and `--review` to ask your advisors for a review.

### Other

| Command | What it does |
|---|---|
| `dsrc help` | Show every command |
| `dsrc <command> --help` | Show the options and examples of a command |
| `dsrc upgrade` | Install the latest version |
| `dsrc version` | Show the installed version |

## Using plain git or VS Code

After `dsrc login`, folders created with `dsrc clone` or connected with `dsrc link` also work with `git push`, `git pull` and the Source Control panel in VS Code. They use the same sign-in.

## Sign-in data and settings

Your sign-in is stored on your computer in a file that belongs to your account, and it lasts 180 days:

- Linux and macOS: `~/.config/dsrc/config.json`
- Windows: `%APPDATA%\dsrc\config.json`

You can revoke it with `dsrc logout`, or on the website from the account menu.

| Variable | Purpose |
|---|---|
| `DSRC_SERVER` | Address of another project tracker server |
| `DSRC_CONFIG_DIR` | Another folder for the sign-in file |
| `NO_COLOR` | Turn off colors |
