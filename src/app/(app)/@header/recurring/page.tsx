// No top-bar actions here. An explicit page, not a catch-all: one would also match /login, outside (app), and break strict route matching.
export default function NoHeaderActions() {
  return null;
}
