package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

var collections = map[string]bool{
	"products": true, "partners": true, "quotes": true, "orders": true, "vouchers": true, "invoices": true,
}
var kvKeys = map[string]bool{"settings": true, "taxInputs": true, "counters": true}

type docOut struct {
	Collection string          `json:"collection"`
	ID         string          `json:"id"`
	Data       json.RawMessage `json:"data,omitempty"`
	Deleted    bool            `json:"deleted,omitempty"`
}

func (a *App) currentRev(ctx context.Context) int64 {
	var r int64
	_ = a.db.QueryRow(ctx, `SELECT GREATEST(COALESCE((SELECT max(rev) FROM docs),0), COALESCE((SELECT max(rev) FROM kv),0))`).Scan(&r)
	return r
}

// GET /api/changes?since=N  (since=0 => toàn bộ dữ liệu hiện có)
func (a *App) changes(c *gin.Context) {
	ctx := c.Request.Context()
	since, _ := strconv.ParseInt(c.DefaultQuery("since", "0"), 10, 64)
	rev := a.currentRev(ctx)
	q := `SELECT collection, id, data, deleted FROM docs WHERE rev > $1 AND rev <= $2`
	if since == 0 {
		q += ` AND NOT deleted`
	}
	rows, err := a.db.Query(ctx, q+` ORDER BY rev`, since, rev)
	if err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}
	docs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (docOut, error) {
		var d docOut
		var raw []byte
		err := r.Scan(&d.Collection, &d.ID, &raw, &d.Deleted)
		if !d.Deleted {
			d.Data = raw
		}
		return d, err
	})
	if err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}
	kv := map[string]json.RawMessage{}
	krows, err := a.db.Query(ctx, `SELECT key, value FROM kv WHERE rev > $1 AND rev <= $2`, since, rev)
	if err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}
	for krows.Next() {
		var k string
		var v []byte
		if krows.Scan(&k, &v) == nil {
			kv[k] = v
		}
	}
	krows.Close()
	if docs == nil {
		docs = []docOut{}
	}
	c.JSON(200, gin.H{"rev": rev, "docs": docs, "kv": kv})
}

type syncIn struct {
	Ops []struct {
		Op         string          `json:"op"` // put | del
		Collection string          `json:"collection"`
		ID         string          `json:"id"`
		Data       json.RawMessage `json:"data"`
	} `json:"ops"`
	KV map[string]json.RawMessage `json:"kv"`
}

// POST /api/sync : ghi các thay đổi trong một transaction.
func (a *App) sync(c *gin.Context) {
	var in syncIn
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(400, gin.H{"error": "Dữ liệu không hợp lệ"})
		return
	}
	u, ctx := me(c), c.Request.Context()
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		// khoá tuần tự các lượt ghi để số rev luôn được commit theo thứ tự tăng dần
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(42)`); err != nil {
			return err
		}
		for _, op := range in.Ops {
			if !collections[op.Collection] || op.ID == "" || len(op.ID) > 64 {
				return fmt.Errorf("bảng dữ liệu hoặc mã không hợp lệ: %s/%s", op.Collection, op.ID)
			}
			switch op.Op {
			case "put":
				var probe map[string]any
				if json.Unmarshal(op.Data, &probe) != nil || probe["id"] != op.ID {
					return fmt.Errorf("bản ghi %s/%s không hợp lệ", op.Collection, op.ID)
				}
				_, err := tx.Exec(ctx, `INSERT INTO docs(collection,id,data,deleted,rev,updated_by) VALUES ($1,$2,$3,false,nextval('rev_seq'),$4)
					ON CONFLICT (collection,id) DO UPDATE SET data=EXCLUDED.data, deleted=false, rev=EXCLUDED.rev, updated_at=now(), updated_by=EXCLUDED.updated_by`,
					op.Collection, op.ID, op.Data, u.ID)
				if err != nil {
					return err
				}
			case "del":
				if _, err := tx.Exec(ctx, `UPDATE docs SET deleted=true, data=NULL, rev=nextval('rev_seq'), updated_at=now(), updated_by=$3 WHERE collection=$1 AND id=$2`,
					op.Collection, op.ID, u.ID); err != nil {
					return err
				}
				_, _ = tx.Exec(ctx, `INSERT INTO audit(user_id, action, target) VALUES ($1,'delete',$2)`, u.ID, op.Collection+"/"+op.ID)
			default:
				return fmt.Errorf("thao tác không hợp lệ: %s", op.Op)
			}
		}
		for k, v := range in.KV {
			if !kvKeys[k] {
				return fmt.Errorf("khoá không hợp lệ: %s", k)
			}
			if k == "settings" && u.Role != "admin" {
				return errForbidden
			}
			var sql string
			switch k {
			case "counters": // lấy số lớn nhất cho từng tiền tố để không bị lùi số chứng từ
				sql = `INSERT INTO kv(key,value,rev,updated_by) VALUES ($1,$2,nextval('rev_seq'),$3)
					ON CONFLICT (key) DO UPDATE SET value = (
					  SELECT COALESCE(jsonb_object_agg(k, GREATEST(COALESCE((kv.value->>k)::bigint,0), COALESCE((EXCLUDED.value->>k)::bigint,0))), '{}'::jsonb)
					  FROM (SELECT jsonb_object_keys(kv.value) AS k UNION SELECT jsonb_object_keys(EXCLUDED.value)) ks
					), rev=EXCLUDED.rev, updated_at=now(), updated_by=EXCLUDED.updated_by`
			case "taxInputs": // gộp theo kỳ thuế
				sql = `INSERT INTO kv(key,value,rev,updated_by) VALUES ($1,$2,nextval('rev_seq'),$3)
					ON CONFLICT (key) DO UPDATE SET value = kv.value || EXCLUDED.value, rev=EXCLUDED.rev, updated_at=now(), updated_by=EXCLUDED.updated_by`
			default:
				sql = `INSERT INTO kv(key,value,rev,updated_by) VALUES ($1,$2,nextval('rev_seq'),$3)
					ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, rev=EXCLUDED.rev, updated_at=now(), updated_by=EXCLUDED.updated_by`
			}
			if _, err := tx.Exec(ctx, sql, k, v, u.ID); err != nil {
				return err
			}
		}
		return nil
	})
	if err == errForbidden {
		c.JSON(403, gin.H{"error": "Chỉ quản trị viên được sửa phần Cài đặt"})
		return
	}
	if err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	c.JSON(200, gin.H{"rev": a.currentRev(ctx)})
}

var errForbidden = fmt.Errorf("forbidden")

// POST /api/import : thay toàn bộ dữ liệu (khôi phục từ file sao lưu JSON). Chỉ admin.
func (a *App) importAll(c *gin.Context) {
	var in map[string]json.RawMessage
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(400, gin.H{"error": "File sao lưu không hợp lệ"})
		return
	}
	u, ctx := me(c), c.Request.Context()
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		// khoá tuần tự các lượt ghi để số rev luôn được commit theo thứ tự tăng dần
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(42)`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE docs SET deleted=true, data=NULL, rev=nextval('rev_seq'), updated_by=$1 WHERE NOT deleted`, u.ID); err != nil {
			return err
		}
		for coll := range collections {
			var items []json.RawMessage
			if raw, ok := in[coll]; ok {
				if err := json.Unmarshal(raw, &items); err != nil {
					return fmt.Errorf("%s: %w", coll, err)
				}
			}
			for _, it := range items {
				var p struct {
					ID string `json:"id"`
				}
				if json.Unmarshal(it, &p) != nil || p.ID == "" {
					return fmt.Errorf("%s: bản ghi thiếu id", coll)
				}
				if _, err := tx.Exec(ctx, `INSERT INTO docs(collection,id,data,deleted,rev,updated_by) VALUES ($1,$2,$3,false,nextval('rev_seq'),$4)
					ON CONFLICT (collection,id) DO UPDATE SET data=EXCLUDED.data, deleted=false, rev=EXCLUDED.rev, updated_at=now(), updated_by=EXCLUDED.updated_by`,
					coll, p.ID, it, u.ID); err != nil {
					return err
				}
			}
		}
		for k := range kvKeys {
			v, ok := in[k]
			if !ok || string(v) == "null" {
				v = json.RawMessage(`{}`)
			}
			if _, err := tx.Exec(ctx, `INSERT INTO kv(key,value,rev,updated_by) VALUES ($1,$2,nextval('rev_seq'),$3)
				ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, rev=EXCLUDED.rev, updated_at=now(), updated_by=EXCLUDED.updated_by`, k, v, u.ID); err != nil {
				return err
			}
		}
		_, err := tx.Exec(ctx, `INSERT INTO audit(user_id, action) VALUES ($1,'import_all')`, u.ID)
		return err
	})
	if err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	c.JSON(200, gin.H{"rev": a.currentRev(ctx)})
}
