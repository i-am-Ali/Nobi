package broker_test

import (
	"testing"
	"time"

	"github.com/i-am-Ali/nobi/services/broker/internal/broker"
	"github.com/i-am-Ali/nobi/services/broker/internal/models"
	"github.com/i-am-Ali/nobi/services/broker/internal/store"
)

func TestStoreOperations(t *testing.T) {
	st := store.NewMemoryStore()

	// 1. Create users
	alice, err := st.CreateUser("alice", "Alice")
	if err != nil {
		t.Fatalf("Failed to create user Alice: %v", err)
	}

	bob, err := st.CreateUser("bob", "Bob")
	if err != nil {
		t.Fatalf("Failed to create user Bob: %v", err)
	}

	// 2. Prevent duplicate username
	_, err = st.CreateUser("alice", "Alice Clone")
	if err != store.ErrUsernameTaken {
		t.Fatalf("Expected ErrUsernameTaken, got %v", err)
	}

	// 3. Save Bob's PreKey Bundle
	bobBundle := &models.PreKeyBundle{
		UserID:       bob.ID,
		IdentityKey:  "base64IdentityBob",
		SignedPreKey: "base64SignedPreKeyBob",
		OneTimePreKeys: []models.OneTimePreKey{
			{KeyID: 1, PublicKey: "opk1"},
			{KeyID: 2, PublicKey: "opk2"},
		},
	}
	if err := st.SavePreKeyBundle(bobBundle); err != nil {
		t.Fatalf("Failed to save Bob bundle: %v", err)
	}

	// 4. Retrieve Bob's PreKey Bundle
	retrieved, err := st.GetPreKeyBundle(bob.ID)
	if err != nil {
		t.Fatalf("Failed to retrieve Bob bundle: %v", err)
	}
	if retrieved.IdentityKey != bobBundle.IdentityKey {
		t.Fatalf("Expected %s, got %s", bobBundle.IdentityKey, retrieved.IdentityKey)
	}

	// 5. Consume OneTimePreKey
	opk, err := st.ConsumeOneTimePreKey(bob.ID)
	if err != nil || opk == nil || opk.KeyID != 1 {
		t.Fatalf("Expected OPK 1, got %v", opk)
	}

	// 6. Queue offline envelope for Bob
	envelope := &models.BlindEnvelope{
		ID:          "env-123",
		Type:        models.TypeMessage,
		SenderID:    alice.ID,
		RecipientID: bob.ID,
		Payload:     "ciphertextBase64",
		Timestamp:   time.Now().UnixMilli(),
	}
	st.QueueOfflineMessage(bob.ID, envelope)

	offlineList := st.GetOfflineMessages(bob.ID)
	if len(offlineList) != 1 || offlineList[0].ID != "env-123" {
		t.Fatalf("Expected 1 offline message with ID env-123, got %v", offlineList)
	}

	st.ClearOfflineMessages(bob.ID)
	if len(st.GetOfflineMessages(bob.ID)) != 0 {
		t.Fatalf("Expected offline messages to be empty after clearing")
	}
}

func TestHubRouting(t *testing.T) {
	st := store.NewMemoryStore()
	hub := broker.NewHub(st)
	go hub.Run()

	aliceClient := &broker.Client{
		UserID: "user-alice",
		Hub:    hub,
		Send:   make(chan []byte, 10),
	}
	bobClient := &broker.Client{
		UserID: "user-bob",
		Hub:    hub,
		Send:   make(chan []byte, 10),
	}

	// Register Alice and Bob
	hub.RouteEnvelope(&models.BlindEnvelope{
		Type:        models.TypeMessage,
		SenderID:    "user-alice",
		RecipientID: "user-bob",
		Payload:     "hello-blind-relay",
	})

	// Since Bob was not registered yet, message must be queued offline
	time.Sleep(50 * time.Millisecond)
	offline := st.GetOfflineMessages("user-bob")
	if len(offline) != 1 {
		t.Fatalf("Expected 1 offline message queued for Bob, got %d", len(offline))
	}
	_ = aliceClient
	_ = bobClient
}
