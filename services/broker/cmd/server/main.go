package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/i-am-Ali/nobi/services/broker/internal/api"
	"github.com/i-am-Ali/nobi/services/broker/internal/broker"
	"github.com/i-am-Ali/nobi/services/broker/internal/store"
)

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Printf("==================================================")
	log.Printf("  🛡️  NOBI BROKER SERVICE (E2EE RELAY & SIGNALING) ")
	log.Printf("==================================================")

	// 1. Initialize data store
	st := store.NewMemoryStore()

	// 2. Initialize real-time WebSocket Hub
	hub := broker.NewHub(st)
	go hub.Run()

	// 3. Register HTTP & WebSocket routes
	mux := http.NewServeMux()
	serverAPI := api.NewServer(st, hub)
	serverAPI.RegisterRoutes(mux)

	server := &http.Server{
		Addr:         fmt.Sprintf(":%s", port),
		Handler:      mux,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	// 4. Start HTTP server in a separate goroutine
	go func() {
		log.Printf("[Server] Nobi Broker listening on http://localhost:%s", port)
		log.Printf("[Server] WebSocket endpoint: ws://localhost:%s/ws", port)
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("[Server] Fatal listener error: %v", err)
		}
	}()

	// 5. Graceful shutdown handler
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	log.Println("[Server] Gracefully shutting down Nobi Broker...")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if err := server.Shutdown(ctx); err != nil {
		log.Fatalf("[Server] Forced shutdown error: %v", err)
	}

	log.Println("[Server] Nobi Broker exited cleanly.")
}
