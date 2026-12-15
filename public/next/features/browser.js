// The browser pane: an address bar to open and move between web pages.
// Registered with AM.paneKind (features/panes.js, "pane kinds").
export function mount(AM) {
  AM.paneKind('browser', {
    title: 'Browser', icon: 'globe', blurb: 'Open a web page beside the chat', order: 3,
    draw(n) { if (!n.firstChild) n.innerHTML = '<div class="pempty-in">Coming soon.</div>'; },
  });
}
