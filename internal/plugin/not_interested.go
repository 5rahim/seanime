package plugin

import (
	"encoding/json"
	"sort"
	"strconv"
)

const (
	NotInterestedPluginID   = "local-anime-not-interested"
	NotInterestedStorageKey = "anime-not-interested-v1"
)

// NotInterestedState is the parsed snapshot of the Not Interested plugin's
// marks and display toggles exposed to Soranime's frontend for native filtering and sorting.
type NotInterestedState struct {
	Active           bool  `json:"active"`
	Enabled          bool  `json:"enabled"`
	Hide             bool  `json:"hide"`
	InterestedFirst  bool  `json:"interestedFirst"`
	InterestedIDs    []int `json:"interestedIds"`
	NotInterestedIDs []int `json:"notInterestedIds"`
}

func InactiveNotInterestedState() *NotInterestedState {
	return &NotInterestedState{
		Active:           false,
		Enabled:          false,
		Hide:             false,
		InterestedFirst:  false,
		InterestedIDs:    []int{},
		NotInterestedIDs: []int{},
	}
}

func ParseNotInterestedPluginData(pluginDataBytes []byte, active bool) *NotInterestedState {
	if !active {
		return InactiveNotInterestedState()
	}
	if len(pluginDataBytes) == 0 {
		return ParseNotInterestedValue(nil, true)
	}
	var root map[string]json.RawMessage
	if err := json.Unmarshal(pluginDataBytes, &root); err != nil {
		return ParseNotInterestedValue(nil, true)
	}
	raw, ok := root[NotInterestedStorageKey]
	if !ok {
		return ParseNotInterestedValue(nil, true)
	}
	return ParseNotInterestedValue([]byte(raw), true)
}

func ParseNotInterestedValue(raw interface{}, active bool) *NotInterestedState {
	if !active {
		return InactiveNotInterestedState()
	}

	state := &NotInterestedState{
		Active:           true,
		Enabled:          true,
		Hide:             false,
		InterestedFirst:  false,
		InterestedIDs:    []int{},
		NotInterestedIDs: []int{},
	}
	if raw == nil {
		return state
	}

	var bytes []byte
	var err error
	switch v := raw.(type) {
	case []byte:
		bytes = v
	case json.RawMessage:
		bytes = v
	default:
		bytes, err = json.Marshal(v)
		if err != nil {
			return state
		}
	}

	var payload struct {
		Version         *int  `json:"version"`
		Enabled         *bool `json:"enabled"`
		Hide            *bool `json:"hide"`
		InterestedFirst *bool `json:"interestedFirst"`
		InterestedOnly  *bool `json:"interestedOnly"`
		Entries         map[string]struct {
			ID     int    `json:"id"`
			Status string `json:"status"`
		} `json:"entries"`
	}
	if err := json.Unmarshal(bytes, &payload); err != nil {
		return state
	}
	if payload.Version != nil && *payload.Version != 1 {
		return state
	}
	if payload.Enabled != nil {
		state.Enabled = *payload.Enabled
	}
	if payload.Hide != nil {
		state.Hide = *payload.Hide
	}
	if payload.InterestedFirst != nil {
		state.InterestedFirst = *payload.InterestedFirst
	} else if payload.InterestedOnly != nil {
		state.InterestedFirst = *payload.InterestedOnly
	}

	interestedSet := make(map[int]struct{})
	notInterestedSet := make(map[int]struct{})
	for key, entry := range payload.Entries {
		id, convErr := strconv.Atoi(key)
		if convErr != nil || id <= 0 {
			if entry.ID > 0 {
				id = entry.ID
			} else {
				continue
			}
		}
		switch entry.Status {
		case "interested":
			interestedSet[id] = struct{}{}
		case "", "not-interested":
			notInterestedSet[id] = struct{}{}
		}
	}

	interested := make([]int, 0, len(interestedSet))
	for id := range interestedSet {
		interested = append(interested, id)
	}
	notInterested := make([]int, 0, len(notInterestedSet))
	for id := range notInterestedSet {
		notInterested = append(notInterested, id)
	}
	sort.Ints(interested)
	sort.Ints(notInterested)
	state.InterestedIDs = interested
	state.NotInterestedIDs = notInterested
	return state
}
