package broker

import (
	"encoding/json"
	"log"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/i-am-Ali/nobi/services/broker/internal/models"
	"github.com/i-am-Ali/nobi/services/broker/internal/store"
)

// Client represents an active WebSocket peer
type Client struct {
	UserID string
	Hub    *Hub
	Conn   *websocket.Conn
	Send   chan []byte
}

// Hub manages active client connections, blind routing, and signaling
type Hub struct {
	mu         sync.RWMutex
	clients    map[string]*Client // UserID -> Client
	register   chan *Client
	unregister chan *Client
	store      store.Store
}

// NewHub initializes a broker Hub instance
func NewHub(st store.Store) *Hub {
	return &Hub{
		clients:    make(map[string]*Client),
		register:   make(chan *Client),
		unregister: make(chan *Client),
		store:      st,
	}
}

// Run executes the main event loop for client connection management
func (h *Hub) Run() {
	for {
		select {
		case client := <-h.register:
			h.mu.Lock()
			h.clients[client.UserID] = client
			h.mu.Unlock()
			log.Printf("[Hub] Client connected: user_id=%s (Active: %d)", client.UserID, len(h.clients))

			// Deliver any queued offline messages
			go h.deliverOfflineMessages(client)

			// Broadcast presence update
			go h.broadcastPresence(client.UserID, true)

		case client := <-h.unregister:
			h.mu.Lock()
			if existing, ok := h.clients[client.UserID]; ok && existing == client {
				delete(h.clients, client.UserID)
				close(client.Send)
			}
			h.mu.Unlock()
			log.Printf("[Hub] Client disconnected: user_id=%s (Active: %d)", client.UserID, len(h.clients))

			// Broadcast presence update
			go h.broadcastPresence(client.UserID, false)
		}
	}
}

// RouteEnvelope delivers a blind encrypted packet or WebRTC signal to the designated recipient
func (h *Hub) RouteEnvelope(env *models.BlindEnvelope) {
	if env.ID == "" {
		env.ID = uuid.New().String()
	}
	if env.Timestamp == 0 {
		env.Timestamp = time.Now().UTC().UnixMilli()
	}

	payloadBytes, err := json.Marshal(env)
	if err != nil {
		log.Printf("[Hub] Failed to serialize envelope: %v", err)
		return
	}

	h.mu.RLock()
	targetClient, isOnline := h.clients[env.RecipientID]
	h.mu.RUnlock()

	if isOnline {
		select {
		case targetClient.Send <- payloadBytes:
			// Successfully sent to live client
			log.Printf("[Hub] Relayed envelope %s (%s) from %s -> %s", env.ID, env.Type, env.SenderID, env.RecipientID)
			return
		default:
			// Recipient buffer full, treat as disconnected
			log.Printf("[Hub] Recipient %s buffer full, closing", env.RecipientID)
			h.unregister <- targetClient
		}
	}

	// Recipient is offline: store encrypted envelope for asynchronous delivery
	// Note: We only queue persistent messages and handshakes; real-time call invites/candidates expire
	if env.Type == models.TypeMessage || env.Type == models.TypeHandshake {
		log.Printf("[Hub] Recipient %s offline. Queueing envelope %s in offline mailbox", env.RecipientID, env.ID)
		h.store.QueueOfflineMessage(env.RecipientID, env)
	}
}

func (h *Hub) deliverOfflineMessages(client *Client) {
	offlineMessages := h.store.GetOfflineMessages(client.UserID)
	if len(offlineMessages) == 0 {
		return
	}

	log.Printf("[Hub] Delivering %d queued offline messages to user %s", len(offlineMessages), client.UserID)
	for _, env := range offlineMessages {
		bytes, err := json.Marshal(env)
		if err == nil {
			client.Send <- bytes
		}
	}

	h.store.ClearOfflineMessages(client.UserID)
}

func (h *Hub) broadcastPresence(userID string, isOnline bool) {
	presenceEnvelope := &models.BlindEnvelope{
		ID:        uuid.New().String(),
		Type:      models.TypePresence,
		SenderID:  userID,
		Timestamp: time.Now().UTC().UnixMilli(),
		Payload: map[string]interface{}{
			"userId":   userID,
			"isOnline": isOnline,
		},
	}

	bytes, err := json.Marshal(presenceEnvelope)
	if err != nil {
		return
	}

	h.mu.RLock()
	defer h.mu.RUnlock()

	for id, client := range h.clients {
		if id != userID {
			select {
			case client.Send <- bytes:
			default:
			}
		}
	}
}

// GetOnlineUsers returns list of currently connected user IDs
func (h *Hub) GetOnlineUsers() []string {
	h.mu.RLock()
	defer h.mu.RUnlock()

	list := make([]string, 0, len(h.clients))
	for id := range h.clients {
		list = append(list, id)
	}
	return list
}
