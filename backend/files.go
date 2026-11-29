package main

import (
	"fmt"
	"io"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/minio/minio-go/v7"
)

var safeName = regexp.MustCompile(`[^a-zA-Z0-9._-]+`)

// POST /api/files (multipart, trường "file") -> lưu vào Garage (S3)
func (a *App) uploadFile(c *gin.Context) {
	if a.s3 == nil {
		c.JSON(503, gin.H{"error": "Máy chủ chưa cấu hình lưu tệp"})
		return
	}
	fh, err := c.FormFile("file")
	if err != nil {
		c.JSON(400, gin.H{"error": "Thiếu tệp"})
		return
	}
	if fh.Size > 20<<20 {
		c.JSON(413, gin.H{"error": "Tệp tối đa 20MB"})
		return
	}
	f, err := fh.Open()
	if err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	defer f.Close()
	ct := fh.Header.Get("Content-Type")
	if ct == "" {
		ct = "application/octet-stream"
	}
	name := safeName.ReplaceAllString(filepath.Base(fh.Filename), "_")
	key := fmt.Sprintf("%s/%s-%s", time.Now().Format("2006/01"), token()[:16], name)
	ctx := c.Request.Context()
	if _, err := a.s3.PutObject(ctx, a.bucket, key, f, fh.Size, minio.PutObjectOptions{ContentType: ct}); err != nil {
		c.JSON(502, gin.H{"error": "Không lưu được tệp: " + err.Error()})
		return
	}
	_, _ = a.db.Exec(ctx, `INSERT INTO files(key,name,content_type,size,created_by) VALUES ($1,$2,$3,$4,$5)`, key, fh.Filename, ct, fh.Size, me(c).ID)
	c.JSON(200, gin.H{"key": key, "name": fh.Filename, "size": fh.Size})
}

// GET /api/files/*key -> tải tệp qua API (không lộ Garage ra ngoài)
func (a *App) downloadFile(c *gin.Context) {
	key := strings.TrimPrefix(c.Param("key"), "/")
	ctx := c.Request.Context()
	var name, ct string
	if err := a.db.QueryRow(ctx, `SELECT name, content_type FROM files WHERE key=$1`, key).Scan(&name, &ct); err != nil || a.s3 == nil {
		c.JSON(404, gin.H{"error": "Không tìm thấy tệp"})
		return
	}
	obj, err := a.s3.GetObject(ctx, a.bucket, key, minio.GetObjectOptions{})
	if err != nil {
		c.JSON(502, gin.H{"error": err.Error()})
		return
	}
	defer obj.Close()
	c.Header("Content-Type", ct)
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, safeName.ReplaceAllString(name, "_")))
	_, _ = io.Copy(c.Writer, obj)
}
