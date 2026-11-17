package models

import "time"

// User represents a registered cryptographic identity on Nobi
type User struct {
	ID          string    `json:"id"`
	Username    string    `json:"username"`
	DisplayName string    `json:"displayName"`
	CreatedAt   time.Time `json:"createdAt"`
}

// OneTimePreKey represents a single-use public key for asynchronous X3DH
type OneTimePreKey struct {
	KeyID     int    `json:"keyId"`
	PublicKey string `json:"publicKey"` // Base64 ECDH public key
}

// PreKeyBundle holds public cryptographic material uploaded by a client
type PreKeyBundle struct {
	UserID         string          `json:"userId"`
	IdentityKey    string          `json:"identityKey"`    // Base64 public identity key
	SignedPreKey   string          `json:"signedPreKey"`   // Base64 signed pre-key
	OneTimePreKeys []OneTimePreKey `json:"oneTimePreKeys"` // Array of OPKs
	UpdatedAt      time.Time       `json:"updatedAt"`
}

// EnvelopeType defines the action for blind WebSocket packet routing
type EnvelopeType string

const (
	TypeHandshake     EnvelopeType = "handshake"
	TypeMessage       EnvelopeType = "message"
	TypeCallOffer     EnvelopeType = "call_offer"
	TypeCallAnswer    EnvelopeType = "call_answer"
	TypeIceCandidate  EnvelopeType = "ice_candidate"
	TypePresence      EnvelopeType = "presence"
	TypeAck           EnvelopeType = "ack"
	TypeError         EnvelopeType = "error"
)

// BlindEnvelope is the blind packet relayed between clients.
// The broker server NEVER inspects or possesses keys to decrypt the Payload or HandshakeHeader.
type BlindEnvelope struct {
	ID              string       `json:"id"`
	Type            EnvelopeType `json:"type"`
	SenderID        string       `json:"senderId"`
	RecipientID     string       `json:"recipientId"`
	HandshakeHeader interface{}  `json:"handshakeHeader,omitempty"` // X3DH header (if first message)
	Payload         interface{}  `json:"payload,omitempty"`         // Encrypted AES-256-GCM ciphertext + IV
	Timestamp       int64        `json:"timestamp"`
}

// RegisterRequest payload for initial account creation
type RegisterRequest struct {
	Username    string `json:"username"`
	DisplayName string `json:"displayName"`
}

// RegisterResponse returns newly provisioned user profile
type RegisterResponse struct {
	User User `json:"user"`
}
