// The changes pane: git status and the diff of the space's folder, when it is a git repository.
// Registered with AM.paneKind (features/panes.js, "pane kinds").
export function mount(AM) {
  AM.paneKind('git', {
    title: 'Changes', icon: 'branch', blurb: 'git status and diff of the folder', order: 2,
    draw(n) { if (!n.firstChild) n.innerHTML = '<div class="pempty-in">Coming soon.</div>'; },
  });
}
