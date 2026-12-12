--[[
	PlayTimeTracker  (put this as a Script in ServerScriptService)

	Saves, for every player:
	  firstJoin    - when they first played (unix time)
	  lastSeen     - when they last played
	  totalSeconds - total time played
	  sessions     - how many times they joined

	The website reads this from the "PlayStats_v1" DataStore.
	It only starts counting from the day you add this script.
]]

local Players = game:GetService("Players")
local DataStoreService = game:GetService("DataStoreService")
local RunService = game:GetService("RunService")

local store = DataStoreService:GetDataStore("PlayStats_v1")
local AUTOSAVE_EVERY = 120 -- seconds

local sessionStart = {} -- [userId] = os.time() of the last save point
local sessionBegan = {} -- [userId] = os.time() when this visit started

local function update(userId, fn)
	local ok, err = pcall(function()
		store:UpdateAsync(tostring(userId), function(old)
			return fn(old or {})
		end)
	end)
	if not ok then
		warn("[PlayTimeTracker] save failed for", userId, err)
	end
	return ok
end

local function onJoin(player)
	local now = os.time()
	sessionStart[player.UserId] = now
	sessionBegan[player.UserId] = now
	update(player.UserId, function(data)
		data.firstJoin = data.firstJoin or now
		data.lastSeen = now
		data.sessions = (data.sessions or 0) + 1
		data.totalSeconds = data.totalSeconds or 0
		data.name = player.Name
		return data
	end)
end

local function flush(player, leaving)
	local start = sessionStart[player.UserId]
	if not start then return end
	local now = os.time()
	local elapsed = math.max(0, now - start)
	local sessionLength = now - (sessionBegan[player.UserId] or start)
	if leaving then
		sessionStart[player.UserId] = nil
		sessionBegan[player.UserId] = nil
	else
		sessionStart[player.UserId] = now
	end
	local ok = update(player.UserId, function(data)
		data.firstJoin = data.firstJoin or start
		data.lastSeen = now
		data.totalSeconds = (data.totalSeconds or 0) + elapsed
		data.longestSession = math.max(data.longestSession or 0, sessionLength)
		data.name = player.Name
		return data
	end)
	if not ok and not leaving then
		sessionStart[player.UserId] = start -- keep the time so the next save adds it
	end
end

Players.PlayerAdded:Connect(onJoin)
for _, p in ipairs(Players:GetPlayers()) do
	task.spawn(onJoin, p)
end

Players.PlayerRemoving:Connect(function(player)
	flush(player, true)
end)

task.spawn(function()
	while true do
		task.wait(AUTOSAVE_EVERY)
		for _, p in ipairs(Players:GetPlayers()) do
			task.spawn(flush, p, false)
		end
	end
end)

game:BindToClose(function()
	local left = 0
	for _, p in ipairs(Players:GetPlayers()) do
		left += 1
		task.spawn(function()
			flush(p, true)
			left -= 1
		end)
	end
	local t = os.clock()
	while left > 0 and os.clock() - t < 25 do
		task.wait(0.1)
	end
end)
