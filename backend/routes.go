package main

import (
	"github.com/gin-gonic/gin"
)

func (a *App) routes(r *gin.Engine) {
	api := r.Group("/api")
	api.GET("/healthz", func(c *gin.Context) {
		if err := a.db.Ping(c.Request.Context()); err != nil {
			c.JSON(503, gin.H{"ok": false})
			return
		}
		c.JSON(200, gin.H{"ok": true, "files": a.s3 != nil})
	})
	api.POST("/auth/login", a.login)
	api.POST("/auth/logout", a.logout)

	v := api.Group("", a.requireRole("viewer"))
	v.GET("/auth/me", func(c *gin.Context) { c.JSON(200, me(c)) })
	v.POST("/auth/password", a.changePassword)
	v.GET("/changes", a.changes)
	v.GET("/files/*key", a.downloadFile)

	s := api.Group("", a.requireRole("staff"))
	s.POST("/sync", a.sync)
	s.POST("/files", a.uploadFile)

	ad := api.Group("", a.requireRole("admin"))
	ad.POST("/import", a.importAll)
	ad.GET("/users", a.listUsers)
	ad.POST("/users", a.createUser)
	ad.PATCH("/users/:id", a.updateUser)
}
