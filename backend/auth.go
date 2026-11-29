package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"
)

const (
	cookieName = "sbh_sid"
	sessionTTL = 7 * 24 * time.Hour
)

type User struct {
	ID       int64  `json:"id"`
	Username string `json:"username"`
	FullName string `json:"fullName"`
	Role     string `json:"role"`
	Active   bool   `json:"active"`
}

var roleRank = map[string]int{"viewer": 1, "staff": 2, "admin": 3}

func token() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (a *App) loadUser(ctx context.Context, id int64) (*User, error) {
	u := &User{}
	err := a.db.QueryRow(ctx, `SELECT id, username, full_name, role, active FROM users WHERE id=$1`, id).
		Scan(&u.ID, &u.Username, &u.FullName, &u.Role, &u.Active)
	return u, err
}

// requireRole: kiểm tra phiên đăng nhập (Redis) và quyền tối thiểu.
func (a *App) requireRole(min string) gin.HandlerFunc {
	return func(c *gin.Context) {
		sid, err := c.Cookie(cookieName)
		if err != nil || sid == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "Chưa đăng nhập"})
			return
		}
		ctx := c.Request.Context()
		v, err := a.rdb.Get(ctx, "sess:"+sid).Result()
		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "Phiên đăng nhập đã hết hạn"})
			return
		}
		id, _ := strconv.ParseInt(v, 10, 64)
		u, err := a.loadUser(ctx, id)
		if err != nil || !u.Active {
			a.rdb.Del(ctx, "sess:"+sid)
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "Tài khoản không còn hoạt động"})
			return
		}
		a.rdb.Expire(ctx, "sess:"+sid, sessionTTL)
		if roleRank[u.Role] < roleRank[min] {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "Bạn không có quyền thực hiện thao tác này"})
			return
		}
		c.Set("user", u)
		c.Set("sid", sid)
		c.Next()
	}
}

func me(c *gin.Context) *User { return c.MustGet("user").(*User) }

func (a *App) audit(ctx context.Context, uid int64, action, target string) {
	_, _ = a.db.Exec(ctx, `INSERT INTO audit(user_id, action, target) VALUES ($1,$2,$3)`, uid, action, target)
}

func (a *App) setCookie(c *gin.Context, v string, maxAge int) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(cookieName, v, maxAge, "/", "", a.secure, true)
}

func (a *App) login(c *gin.Context) {
	var in struct{ Username, Password string }
	if c.ShouldBindJSON(&in) != nil {
		c.JSON(400, gin.H{"error": "Dữ liệu không hợp lệ"})
		return
	}
	ctx := c.Request.Context()
	lk := "login:" + c.ClientIP()
	if n, _ := a.rdb.Incr(ctx, lk).Result(); n == 1 {
		a.rdb.Expire(ctx, lk, 15*time.Minute)
	} else if n > 10 {
		c.JSON(429, gin.H{"error": "Đăng nhập sai quá nhiều lần, thử lại sau 15 phút"})
		return
	}
	var id int64
	var hash string
	var active bool
	err := a.db.QueryRow(ctx, `SELECT id, password_hash, active FROM users WHERE username=$1`,
		strings.ToLower(strings.TrimSpace(in.Username))).Scan(&id, &hash, &active)
	if err != nil || !active || bcrypt.CompareHashAndPassword([]byte(hash), []byte(in.Password)) != nil {
		c.JSON(401, gin.H{"error": "Sai tên đăng nhập hoặc mật khẩu"})
		return
	}
	a.rdb.Del(ctx, lk)
	sid := token()
	a.rdb.Set(ctx, "sess:"+sid, strconv.FormatInt(id, 10), sessionTTL)
	a.rdb.SAdd(ctx, "usess:"+strconv.FormatInt(id, 10), sid)
	a.setCookie(c, sid, int(sessionTTL.Seconds()))
	u, _ := a.loadUser(ctx, id)
	a.audit(ctx, id, "login", "")
	c.JSON(200, u)
}

func (a *App) logout(c *gin.Context) {
	if sid, err := c.Cookie(cookieName); err == nil {
		a.rdb.Del(c.Request.Context(), "sess:"+sid)
	}
	a.setCookie(c, "", -1)
	c.JSON(200, gin.H{"ok": true})
}

func (a *App) killSessions(ctx context.Context, uid int64, except string) {
	k := "usess:" + strconv.FormatInt(uid, 10)
	sids, _ := a.rdb.SMembers(ctx, k).Result()
	for _, s := range sids {
		if s != except {
			a.rdb.Del(ctx, "sess:"+s)
			a.rdb.SRem(ctx, k, s)
		}
	}
}

func (a *App) changePassword(c *gin.Context) {
	var in struct{ Old, New string }
	if c.ShouldBindJSON(&in) != nil || len(in.New) < 8 {
		c.JSON(400, gin.H{"error": "Mật khẩu mới phải có ít nhất 8 ký tự"})
		return
	}
	u, ctx := me(c), c.Request.Context()
	var hash string
	_ = a.db.QueryRow(ctx, `SELECT password_hash FROM users WHERE id=$1`, u.ID).Scan(&hash)
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(in.Old)) != nil {
		c.JSON(400, gin.H{"error": "Mật khẩu hiện tại không đúng"})
		return
	}
	h, _ := bcrypt.GenerateFromPassword([]byte(in.New), bcrypt.DefaultCost)
	_, _ = a.db.Exec(ctx, `UPDATE users SET password_hash=$1 WHERE id=$2`, string(h), u.ID)
	a.killSessions(ctx, u.ID, c.GetString("sid"))
	a.audit(ctx, u.ID, "change_password", "")
	c.JSON(200, gin.H{"ok": true})
}

// ===== Quản lý người dùng (admin) =====

func (a *App) listUsers(c *gin.Context) {
	rows, err := a.db.Query(c.Request.Context(), `SELECT id, username, full_name, role, active FROM users ORDER BY id`)
	if err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}
	list, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (User, error) {
		var u User
		err := r.Scan(&u.ID, &u.Username, &u.FullName, &u.Role, &u.Active)
		return u, err
	})
	if err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}
	c.JSON(200, list)
}

type userIn struct {
	Username *string `json:"username"`
	FullName *string `json:"fullName"`
	Role     *string `json:"role"`
	Active   *bool   `json:"active"`
	Password *string `json:"password"`
}

func (a *App) createUser(c *gin.Context) {
	var in userIn
	if c.ShouldBindJSON(&in) != nil || in.Username == nil || in.Password == nil || in.Role == nil {
		c.JSON(400, gin.H{"error": "Thiếu tên đăng nhập, mật khẩu hoặc vai trò"})
		return
	}
	name := strings.ToLower(strings.TrimSpace(*in.Username))
	if name == "" || len(*in.Password) < 8 || roleRank[*in.Role] == 0 {
		c.JSON(400, gin.H{"error": "Tên đăng nhập trống, mật khẩu dưới 8 ký tự hoặc vai trò sai"})
		return
	}
	full := ""
	if in.FullName != nil {
		full = *in.FullName
	}
	h, _ := bcrypt.GenerateFromPassword([]byte(*in.Password), bcrypt.DefaultCost)
	var id int64
	err := a.db.QueryRow(c.Request.Context(),
		`INSERT INTO users(username, full_name, password_hash, role) VALUES ($1,$2,$3,$4) RETURNING id`,
		name, full, string(h), *in.Role).Scan(&id)
	if err != nil {
		c.JSON(409, gin.H{"error": "Tên đăng nhập đã tồn tại"})
		return
	}
	a.audit(c.Request.Context(), me(c).ID, "create_user", name)
	u, _ := a.loadUser(c.Request.Context(), id)
	c.JSON(200, u)
}

func (a *App) updateUser(c *gin.Context) {
	id, _ := strconv.ParseInt(c.Param("id"), 10, 64)
	var in userIn
	if c.ShouldBindJSON(&in) != nil {
		c.JSON(400, gin.H{"error": "Dữ liệu không hợp lệ"})
		return
	}
	ctx, self := c.Request.Context(), me(c)
	if id == self.ID && ((in.Role != nil && *in.Role != "admin") || (in.Active != nil && !*in.Active)) {
		c.JSON(400, gin.H{"error": "Không thể tự hạ quyền hoặc khoá chính mình"})
		return
	}
	if in.Role != nil && roleRank[*in.Role] == 0 {
		c.JSON(400, gin.H{"error": "Vai trò không hợp lệ"})
		return
	}
	if in.FullName != nil {
		_, _ = a.db.Exec(ctx, `UPDATE users SET full_name=$1 WHERE id=$2`, *in.FullName, id)
	}
	if in.Role != nil {
		_, _ = a.db.Exec(ctx, `UPDATE users SET role=$1 WHERE id=$2`, *in.Role, id)
	}
	if in.Active != nil {
		_, _ = a.db.Exec(ctx, `UPDATE users SET active=$1 WHERE id=$2`, *in.Active, id)
		if !*in.Active {
			a.killSessions(ctx, id, "")
		}
	}
	if in.Password != nil {
		if len(*in.Password) < 8 {
			c.JSON(400, gin.H{"error": "Mật khẩu phải có ít nhất 8 ký tự"})
			return
		}
		h, _ := bcrypt.GenerateFromPassword([]byte(*in.Password), bcrypt.DefaultCost)
		_, _ = a.db.Exec(ctx, `UPDATE users SET password_hash=$1 WHERE id=$2`, string(h), id)
		a.killSessions(ctx, id, "")
	}
	if in.Password != nil {
		masked := "***"
		in.Password = &masked
	}
	b, _ := json.Marshal(in)
	a.audit(ctx, self.ID, "update_user", c.Param("id")+" "+string(b))
	u, err := a.loadUser(ctx, id)
	if err != nil {
		c.JSON(404, gin.H{"error": "Không tìm thấy người dùng"})
		return
	}
	c.JSON(200, u)
}

