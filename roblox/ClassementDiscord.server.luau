-- À placer dans ServerScriptService (Script normal, pas LocalScript).
-- Publie le classement et les succès lus par le bot Discord.

-- ====== À RÉGLER ======
-- Nom de la valeur dans "leaderstats" à classer (un nombre entier positif).
local STAT = "Survies"
-- Identifiants des badges de ton jeu, par exemple { 123456, 789012 }. Vide = pas de succès.
local BADGES: { number } = {}
-- ======================

local BadgeService = game:GetService("BadgeService")
local DataStoreService = game:GetService("DataStoreService")
local Players = game:GetService("Players")

local classement = DataStoreService:GetOrderedDataStore("ClassementDiscord")
local succes = DataStoreService:GetDataStore("SuccesDiscord")
local INTERVALLE = 180

local nomsBadges: { [number]: string } = {}
local dejaPublie: { [number]: number } = {}

local function publierScore(player: Player)
	local leaderstats = player:FindFirstChild("leaderstats")
	local stat = leaderstats and leaderstats:FindFirstChild(STAT)
	if not stat or type(stat.Value) ~= "number" then
		return
	end
	local score = math.floor(stat.Value)
	if score <= 0 or dejaPublie[player.UserId] == score then
		return
	end
	local ok, err = pcall(function()
		-- On garde le meilleur score : une sauvegarde pas encore chargée ne peut pas l'effacer.
		classement:UpdateAsync(tostring(player.UserId), function(ancien)
			return math.max(ancien or 0, score)
		end)
	end)
	if ok then
		dejaPublie[player.UserId] = score
	else
		warn("[ClassementDiscord] " .. tostring(err))
	end
end

local function nomBadge(id: number): string
	if not nomsBadges[id] then
		local ok, info = pcall(BadgeService.GetBadgeInfoAsync, BadgeService, id)
		if not ok then
			return "Badge " .. id
		end
		nomsBadges[id] = info.Name
	end
	return nomsBadges[id]
end

local function publierSucces(player: Player)
	if #BADGES == 0 then
		return
	end
	local ok, err = pcall(function()
		local obtenus = {}
		-- Roblox accepte 10 badges au maximum par appel.
		for debut = 1, #BADGES, 10 do
			local groupe = table.move(BADGES, debut, math.min(debut + 9, #BADGES), 1, {})
			for _, id in BadgeService:CheckUserBadgesAsync(player.UserId, groupe) do
				table.insert(obtenus, nomBadge(id))
			end
		end
		succes:SetAsync(tostring(player.UserId), { obtenus = obtenus, total = #BADGES })
	end)
	if not ok then
		warn("[SuccesDiscord] " .. tostring(err))
	end
end

Players.PlayerAdded:Connect(publierSucces)
for _, player in Players:GetPlayers() do
	task.spawn(publierSucces, player)
end

Players.PlayerRemoving:Connect(function(player)
	publierScore(player)
	publierSucces(player)
	dejaPublie[player.UserId] = nil
end)

game:BindToClose(function()
	for _, player in Players:GetPlayers() do
		task.spawn(publierScore, player)
	end
	task.wait(3)
end)

while true do
	task.wait(INTERVALLE)
	for _, player in Players:GetPlayers() do
		publierScore(player)
	end
end
