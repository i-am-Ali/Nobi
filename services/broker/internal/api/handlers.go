package api

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/i-am-Ali/nobi/services/broker/internal/broker"
	"github.com/i-am-Ali/nobi/services/broker/internal/models"
	"github.com/i-am-Ali/nobi/services/broker/internal/store"
)

// Server coordinates HTTP endpoints and WebSocket routing
type Server struct {
	store store.Store
	hub   *broker.Hub
}

// NewServer initializes the API Server
func NewServer(st store.Store, hub *broker.Hub) *Server {
	return &Server{
		store: st,
		hub:   hub,
	}
}

// RegisterRoutes attaches REST and WebSocket handlers to an HTTP ServeMux
func (s *Server) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/health", s.handleHealth)
	mux.HandleFunc("/api/v1/auth/register", s.corsMiddleware(s.handleRegister))
	mux.HandleFunc("/api/v1/users", s.corsMiddleware(s.handleListUsers))
	mux.HandleFunc("/api/v1/keys/prekeys", s.corsMiddleware(s.handleUploadPreKeys))
	mux.HandleFunc("/api/v1/keys/", s.corsMiddleware(s.handleGetPreKeys))
	mux.HandleFunc("/ws", func(w http.ResponseWriter, r *http.Request) {
		broker.ServeWs(s.hub, w, r)
	})
}

func (s *Server) corsMiddleware(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}

		next(w, r)
	}
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"status":    "healthy",
		"service":   "nobi-broker",
		"version":   "0.1.0",
		"connected": len(s.hub.GetOnlineUsers()),
	})
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req models.RegisterRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	if strings.TrimSpace(req.Username) == "" {
		http.Error(w, "Username cannot be empty", http.StatusBadRequest)
		return
	}

	user, err := s.store.CreateUser(req.Username, req.DisplayName)
	if err != nil {
		if err == store.ErrUsernameTaken {
			http.Error(w, "Username already taken", http.StatusConflict)
			return
		}
		http.Error(w, "Internal server error", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(models.RegisterResponse{User: *user})
}

func (s *Server) handleListUsers(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	users := s.store.ListUsers()
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(users)
}

func (s *Server) handleUploadPreKeys(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var bundle models.PreKeyBundle
	if err := json.NewDecoder(r.Body).Decode(&bundle); err != nil {
		http.Error(w, "Invalid pre-key bundle format", http.StatusBadRequest)
		return
	}

	if bundle.UserID == "" || bundle.IdentityKey == "" || bundle.SignedPreKey == "" {
		http.Error(w, "Missing required cryptographic key material", http.StatusBadRequest)
		return
	}

	if err := s.store.SavePreKeyBundle(&bundle); err != nil {
		http.Error(w, "Failed to save pre-key bundle", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleGetPreKeys(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	// Path format: /api/v1/keys/{userId}
	parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
	if len(parts) < 4 {
		http.Error(w, "User ID missing in URL path", http.StatusBadRequest)
		return
	}
	targetUserID := parts[3]

	bundle, err := s.store.GetPreKeyBundle(targetUserID)
	if err != nil {
		http.Error(w, "User cryptographic keys not found", http.StatusNotFound)
		return
	}

	// Atomically consume one-time prekey for X3DH freshness
	opk, _ := s.store.ConsumeOneTimePreKey(targetUserID)
	if opk != nil {
		bundle.OneTimePreKeys = []models.OneTimePreKey{*opk}
	} else {
		bundle.OneTimePreKeys = nil
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(bundle)
}
