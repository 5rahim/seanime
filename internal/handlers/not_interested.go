package handlers

import (
	"errors"
	"seanime/internal/database/models"
	"seanime/internal/plugin"

	"github.com/labstack/echo/v4"
	"gorm.io/gorm"
)

// HandleGetNotInterestedState
//
//	@summary returns the active Not Interested plugin state for native UI filtering and sorting.
//	@route /api/v1/extensions/not-interested [GET]
//	@returns plugin.NotInterestedState
func (h *Handler) HandleGetNotInterestedState(c echo.Context) error {
	if h.App.ExtensionRepository == nil || !h.App.ExtensionRepository.IsPluginLoaded(plugin.NotInterestedPluginID) {
		return h.RespondWithData(c, plugin.InactiveNotInterestedState())
	}

	var pluginData models.PluginData
	err := h.App.Database.Gorm().Where("plugin_id = ?", plugin.NotInterestedPluginID).First(&pluginData).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return h.RespondWithData(c, plugin.ParseNotInterestedValue(nil, true))
		}
		return h.RespondWithError(c, err)
	}

	return h.RespondWithData(c, plugin.ParseNotInterestedPluginData(pluginData.Data, true))
}
