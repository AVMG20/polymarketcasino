package live

import "slices"

// bus is the sockets watching one table, oldest first. A player may have it open in
// two tabs. The table's lock guards it.
type bus struct{ watchers []watcher }

type watcher struct {
	peer     peer
	playerID string
	name     string
}

func (b *bus) add(p peer, player Player) {
	b.watchers = append(b.watchers, watcher{p, player.ID, player.Name})
}

func (b *bus) remove(p peer) (watcher, bool) {
	i := slices.IndexFunc(b.watchers, func(w watcher) bool { return w.peer == p })
	if i < 0 {
		return watcher{}, false
	}
	gone := b.watchers[i]
	b.watchers = slices.Delete(b.watchers, i, i+1)
	return gone, true
}

func (b *bus) connected(playerID string) bool {
	return slices.ContainsFunc(b.watchers, func(w watcher) bool { return w.playerID == playerID })
}

func (b *bus) broadcast(message any) {
	if len(b.watchers) == 0 {
		return
	}
	payload := encode(message)
	for _, w := range b.watchers {
		w.peer.send(payload)
	}
}

func (b *bus) sendTo(playerID string, message any) {
	if b.connected(playerID) {
		b.deliver(playerID, encode(message))
	}
}

func (b *bus) deliver(playerID string, payload []byte) {
	for _, w := range b.watchers {
		if w.playerID == playerID {
			w.peer.send(payload)
		}
	}
}
