// The half in the window of Circus: starts the server of the page while a tab needs it. All tabs share one server.
export default function startSpeed({openServer, toChats}) {
  toChats({openServer: openServer && (run => openServer('speed', run))});
}
