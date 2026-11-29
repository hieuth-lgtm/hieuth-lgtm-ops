package main

import (
	"context"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
	"github.com/redis/go-redis/v9"
	"golang.org/x/crypto/bcrypt"
)

type App struct {
	db     *pgxpool.Pool
	rdb    *redis.Client
	s3     *minio.Client
	bucket string
	secure bool // cookie Secure
}

const schema = `
CREATE SEQUENCE IF NOT EXISTS rev_seq;
CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','staff','viewer')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS docs (
  collection TEXT NOT NULL,
  id TEXT NOT NULL,
  data JSONB,
  deleted BOOLEAN NOT NULL DEFAULT FALSE,
  rev BIGINT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by BIGINT REFERENCES users(id),
  PRIMARY KEY (collection, id)
);
CREATE INDEX IF NOT EXISTS docs_rev ON docs(rev);
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  rev BIGINT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by BIGINT REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS audit (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id BIGINT REFERENCES users(id),
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS files (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by BIGINT REFERENCES users(id)
);
`

func newApp(ctx context.Context) (*App, error) {
	a := &App{bucket: env("S3_BUCKET", "sobanhang"), secure: env("COOKIE_SECURE", "true") == "true"}
	var err error
	dsn := env("DATABASE_URL", "postgres://sbh:sbh@postgres:5432/sbh")
	for i := 0; i < 30; i++ { // chờ Postgres sẵn sàng
		if a.db, err = pgxpool.New(ctx, dsn); err == nil {
			if err = a.db.Ping(ctx); err == nil {
				break
			}
		}
		time.Sleep(2 * time.Second)
	}
	if err != nil {
		return nil, fmt.Errorf("postgres: %w", err)
	}
	if _, err = a.db.Exec(ctx, schema); err != nil {
		return nil, fmt.Errorf("migrate: %w", err)
	}
	a.rdb = redis.NewClient(&redis.Options{Addr: env("REDIS_ADDR", "redis:6379"), Password: env("REDIS_PASSWORD", "")})
	if err = a.rdb.Ping(ctx).Err(); err != nil {
		return nil, fmt.Errorf("redis: %w", err)
	}
	if err := bootstrapGarage(ctx); err != nil {
		log.Printf("CẢNH BÁO: cấu hình Garage lỗi: %v", err)
	}
	if ep := env("S3_ENDPOINT", ""); ep != "" && env("S3_ACCESS_KEY", "") != "" {
		a.s3, err = minio.New(ep, &minio.Options{
			Creds:  credentials.NewStaticV4(env("S3_ACCESS_KEY", ""), env("S3_SECRET_KEY", ""), ""),
			Secure: env("S3_USE_SSL", "false") == "true",
			Region: env("S3_REGION", "garage"),
		})
		if err != nil {
			return nil, fmt.Errorf("s3: %w", err)
		}
	} else {
		log.Println("CẢNH BÁO: chưa cấu hình S3, tính năng lưu tệp tắt")
	}
	if err = a.ensureAdmin(ctx); err != nil {
		return nil, err
	}
	return a, nil
}

func (a *App) close() {
	a.db.Close()
	_ = a.rdb.Close()
}

func (a *App) ensureAdmin(ctx context.Context) error {
	var n int
	if err := a.db.QueryRow(ctx, `SELECT count(*) FROM users`).Scan(&n); err != nil {
		return err
	}
	if n > 0 {
		return nil
	}
	u, p := env("ADMIN_USERNAME", "admin"), env("ADMIN_PASSWORD", "")
	if len(p) < 8 {
		return fmt.Errorf("chưa có tài khoản nào: cần ADMIN_PASSWORD (ít nhất 8 ký tự) để tạo admin đầu tiên")
	}
	h, _ := bcrypt.GenerateFromPassword([]byte(p), bcrypt.DefaultCost)
	_, err := a.db.Exec(ctx, `INSERT INTO users(username, full_name, password_hash, role) VALUES ($1,'Quản trị',$2,'admin')`, strings.ToLower(u), string(h))
	log.Printf("Đã tạo tài khoản admin '%s'", u)
	return err
}
