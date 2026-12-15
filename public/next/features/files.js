// The file explorer pane: the space's folder as a tree. A click opens the file as its own pane.
// Registered with AM.paneKind (features/panes.js, "pane kinds").
export function mount(AM) {
  AM.paneKind('files', {
    title: 'Files', icon: 'folder', blurb: "Browse the space's folder and open a file", order: 1,
    draw(n) { if (!n.firstChild) n.innerHTML = '<div class="pempty-in">Coming soon.</div>'; },
  });
}
