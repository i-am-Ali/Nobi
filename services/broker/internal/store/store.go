package store

import (
	"errors"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/i-am-Ali/nobi/services/broker/internal/models"
)

var (
	ErrUserNotFound     = errors.New("user not found")
	ErrUsernameTaken    = errors.New("username is already taken")
	ErrPreKeyNotFound   = errors.New("pre-key bundle not found for user")
)

// Store defines repository operations for the Nobi broker
type Store interface {
	CreateUser(username, displayName string) (*models.User, error)
	GetUserByID(id string) (*models.User, error)
	GetUserByUsername(username string) (*models.User, error)
	ListUsers() []*models.User

	SavePreKeyBundle(bundle *models.PreKeyBundle) error
	GetPreKeyBundle(userID string) (*models.PreKeyBundle, error)
	ConsumeOneTimePreKey(userID string) (*models.OneTimePreKey, error)

	QueueOfflineMessage(recipientID string, envelope *models.BlindEnvelope)
	GetOfflineMessages(recipientID string) []*models.BlindEnvelope
	ClearOfflineMessages(recipientID string)
}

// MemoryStore is a high-concurrency, thread-safe in-memory store
type MemoryStore struct {
	mu           sync.RWMutex
	usersByID    map[string]*models.User
	usersByName  map[string]*models.User
	preKeyStore  map[string]*models.PreKeyBundle
	offlineQueue map[string][]*models.BlindEnvelope
}

// NewMemoryStore initializes a ready-to-use MemoryStore
func NewMemoryStore() *MemoryStore {
	return &MemoryStore{
		usersByID:    make(map[string]*models.User),
		usersByName:  make(map[string]*models.User),
		preKeyStore:  make(map[string]*models.PreKeyBundle),
		offlineQueue: make(map[string][]*models.BlindEnvelope),
	}
}

func (s *MemoryStore) CreateUser(username, displayName string) (*models.User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if _, exists := s.usersByName[username]; exists {
		return nil, ErrUsernameTaken
	}

	user := &models.User{
		ID:          uuid.New().String(),
		Username:    username,
		DisplayName: displayName,
		CreatedAt:   time.Now().UTC(),
	}

	s.usersByID[user.ID] = user
	s.usersByName[username] = user
	return user, nil
}

func (s *MemoryStore) GetUserByID(id string) (*models.User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	user, exists := s.usersByID[id]
	if !exists {
		return nil, ErrUserNotFound
	}
	return user, nil
}

func (s *MemoryStore) GetUserByUsername(username string) (*models.User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	user, exists := s.usersByName[username]
	if !exists {
		return nil, ErrUserNotFound
	}
	return user, nil
}

func (s *MemoryStore) ListUsers() []*models.User {
	s.mu.RLock()
	defer s.mu.RUnlock()

	list := make([]*models.User, 0, len(s.usersByID))
	for _, u := range s.usersByID {
		list = append(list, u)
	}
	return list
}

func (s *MemoryStore) SavePreKeyBundle(bundle *models.PreKeyBundle) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	bundle.UpdatedAt = time.Now().UTC()
	s.preKeyStore[bundle.UserID] = bundle
	return nil
}

func (s *MemoryStore) GetPreKeyBundle(userID string) (*models.PreKeyBundle, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	bundle, exists := s.preKeyStore[userID]
	if !exists {
		return nil, ErrPreKeyNotFound
	}

	// Return a copy with 1 OPK to prevent race conditions during X3DH retrieval
	copied := &models.PreKeyBundle{
		UserID:       bundle.UserID,
		IdentityKey:  bundle.IdentityKey,
		SignedPreKey: bundle.SignedPreKey,
		UpdatedAt:    bundle.UpdatedAt,
	}

	if len(bundle.OneTimePreKeys) > 0 {
		copied.OneTimePreKeys = []models.OneTimePreKey{bundle.OneTimePreKeys[0]}
	}

	return copied, nil
}

func (s *MemoryStore) ConsumeOneTimePreKey(userID string) (*models.OneTimePreKey, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	bundle, exists := s.preKeyStore[userID]
	if !exists || len(bundle.OneTimePreKeys) == 0 {
		return nil, nil // OPKs exhausted, client falls back to 3DH
	}

	consumed := bundle.OneTimePreKeys[0]
	bundle.OneTimePreKeys = bundle.OneTimePreKeys[1:]
	return &consumed, nil
}

func (s *MemoryStore) QueueOfflineMessage(recipientID string, envelope *models.BlindEnvelope) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.offlineQueue[recipientID] = append(s.offlineQueue[recipientID], envelope)
}

func (s *MemoryStore) GetOfflineMessages(recipientID string) []*models.BlindEnvelope {
	s.mu.RLock()
	defer s.mu.RUnlock()

	return s.offlineQueue[recipientID]
}

func (s *MemoryStore) ClearOfflineMessages(recipientID string) {
	s.mu.Lock()
	defer s.mu.Unlock()

	delete(s.offlineQueue, recipientID)
}
