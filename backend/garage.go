package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"time"
)

// bootstrapGarage cấu hình Garage một nút lần đầu qua Admin API v1:
// gán layout, nhập khoá S3 từ biến môi trường, tạo bucket và cấp quyền.
// Chạy lại nhiều lần vẫn an toàn.
func bootstrapGarage(ctx context.Context) error {
	admin := env("GARAGE_ADMIN_URL", "")
	tok := env("GARAGE_ADMIN_TOKEN", "")
	if admin == "" || tok == "" {
		return nil
	}
	call := func(method, path string, body any, out any) (int, error) {
		var rd io.Reader
		if body != nil {
			b, _ := json.Marshal(body)
			rd = bytes.NewReader(b)
		}
		req, _ := http.NewRequestWithContext(ctx, method, admin+path, rd)
		req.Header.Set("Authorization", "Bearer "+tok)
		req.Header.Set("Content-Type", "application/json")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			return 0, err
		}
		defer res.Body.Close()
		data, _ := io.ReadAll(res.Body)
		if out != nil && res.StatusCode < 300 {
			_ = json.Unmarshal(data, out)
		}
		if res.StatusCode >= 300 {
			return res.StatusCode, fmt.Errorf("%s %s: %d %s", method, path, res.StatusCode, data)
		}
		return res.StatusCode, nil
	}

	var st struct {
		Node          string `json:"node"`
		LayoutVersion int    `json:"layoutVersion"`
	}
	var err error
	for i := 0; i < 30; i++ {
		if _, err = call("GET", "/v1/status", nil, &st); err == nil {
			break
		}
		time.Sleep(2 * time.Second)
	}
	if err != nil {
		return fmt.Errorf("garage chưa sẵn sàng: %w", err)
	}
	if st.LayoutVersion == 0 {
		cap := int64(10) << 30 // 10GB
		if _, err := call("POST", "/v1/layout", []map[string]any{{"id": st.Node, "zone": "dc1", "capacity": cap, "tags": []string{"sbh"}}}, nil); err != nil {
			return err
		}
		if _, err := call("POST", "/v1/layout/apply", map[string]any{"version": st.LayoutVersion + 1}, nil); err != nil {
			return err
		}
		log.Println("Garage: đã áp dụng layout một nút")
		time.Sleep(2 * time.Second)
	}
	keyID, secret, bucket := env("S3_ACCESS_KEY", ""), env("S3_SECRET_KEY", ""), env("S3_BUCKET", "sobanhang")
	if code, err := call("GET", "/v1/key?id="+keyID, nil, nil); code == 404 || code == 400 {
		if _, err := call("POST", "/v1/key/import", map[string]string{"accessKeyId": keyID, "secretAccessKey": secret, "name": "sobanhang-api"}, nil); err != nil {
			return err
		}
		log.Println("Garage: đã tạo khoá truy cập")
	} else if err != nil {
		return err
	}
	var b struct {
		ID string `json:"id"`
	}
	if code, _ := call("GET", "/v1/bucket?globalAlias="+bucket, nil, &b); code == 404 || code == 400 {
		if _, err := call("POST", "/v1/bucket", map[string]string{"globalAlias": bucket}, &b); err != nil {
			return err
		}
		log.Printf("Garage: đã tạo bucket %s", bucket)
	}
	if b.ID == "" {
		return fmt.Errorf("không lấy được bucket %s", bucket)
	}
	_, err = call("POST", "/v1/bucket/allow", map[string]any{"bucketId": b.ID, "accessKeyId": keyID,
		"permissions": map[string]bool{"read": true, "write": true, "owner": true}}, nil)
	return err
}
