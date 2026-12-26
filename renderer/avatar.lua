-- Runs inside RCCService. RovixRenderer.ps1 puts MODE, ITEMS, COLORS and READY above this.
-- "list" returns "item file" for every mesh and texture the items need. "draw" returns the body and the headshot as PNGs, "spin" a full turn.
local CONTENT = {"MeshId", "TextureId", "Texture", "ShirtTemplate", "PantsTemplate", "Graphic", "BaseTextureId", "OverlayTextureId"}
local function each(root, action)
	action(root)
	for _, child in pairs(root:GetChildren()) do each(child, action) end
end
local function load(id)
	local ok, objects = pcall(function() return game:GetObjects("rbxasset://rovix/" .. id) end)
	if not ok then return {} end
	-- Items come from other people, so nothing in them gets to run.
	local scripts = {}
	for _, object in pairs(objects) do
		each(object, function(instance) if instance:IsA("LuaSourceContainer") then scripts[#scripts + 1] = instance end end)
	end
	for _, script in pairs(scripts) do script:Destroy() end
	return objects
end
local function idOf(value)
	local text = tostring(value):lower()
	return text:match("^%d+$") or text:match("[?&]id=(%d+)") or text:match("^rbxassetid://(%d+)")
end

if MODE == "list" then
	local found = {}
	for _, item in pairs(ITEMS) do
		for _, object in pairs(load(item[1])) do
			each(object, function(instance)
				for _, name in pairs(CONTENT) do
					local ok, value = pcall(function() return instance[name] end)
					local id = ok and value and idOf(value)
					if id and id ~= "0" then found[#found + 1] = item[1] .. " " .. id end
				end
			end)
		end
	end
	return table.concat(found, "\n")
end

local player = game.Players:CreateLocalPlayer(0)
player.CharacterAppearance = ""
player:LoadCharacter(false)
local character = player.Character
for _, child in pairs(character:GetChildren()) do
	if child:IsA("CharacterAppearance") or child:IsA("Accoutrement") then child:Destroy() end
end
for part, color in pairs(COLORS) do
	character[part].Color = Color3.new(color[1] / 255, color[2] / 255, color[3] / 255)
end
local LIMBS = {[0] = "Head", "Torso", "Left Arm", "Right Arm", "Left Leg", "Right Leg"}
local FRONT = 0.45
local worn, plain
local function use(object)
	each(object, function(instance)
		if instance:IsA("CharacterMesh") then return end
		for _, name in pairs(CONTENT) do
			local ok, value = pcall(function() return instance[name] end)
			local id = ok and value and idOf(value)
			-- Clothes without their picture would be invisible, so they count as not drawn.
			if id and not READY[id] and instance:IsA("CharacterAppearance") then plain = true end
			if id then instance[name] = READY[id] and ("rbxasset://rovix/" .. id) or "" end
		end
	end)
	if object:IsA("Folder") or object:IsA("Model") then
		if object.Name ~= "R6" and object:FindFirstChild("R6") then use(object.R6) return end
		for _, child in pairs(object:GetChildren()) do use(child) end
	elseif object:IsA("CharacterMesh") then
		local limb = character:FindFirstChild(LIMBS[object.BodyPart.Value] or "")
		if limb and READY[tostring(object.MeshId)] then
			for _, child in pairs(limb:GetChildren()) do if child:IsA("DataModelMesh") then child:Destroy() end end
			local mesh = Instance.new("SpecialMesh")
			mesh.MeshType = Enum.MeshType.FileMesh
			mesh.MeshId = "rbxasset://rovix/" .. object.MeshId
			local texture = tostring(object.OverlayTextureId)
			if not READY[texture] then texture = tostring(object.BaseTextureId) end
			if READY[texture] then mesh.TextureId = "rbxasset://rovix/" .. texture end
			mesh.Parent = limb
			worn = true
		end
	elseif object:IsA("Decal") then
		if character.Head:FindFirstChild("face") then character.Head.face:Destroy() end
		object.Name = "face"
		object.Parent = character.Head
		worn = true
	elseif object:IsA("DataModelMesh") then
		for _, child in pairs(character.Head:GetChildren()) do if child:IsA("DataModelMesh") then child:Destroy() end end
		object.Parent = character.Head
		worn = true
	elseif object:IsA("Accoutrement") then
		local handle = object:FindFirstChild("Handle")
		local mesh
		for _, child in pairs(handle and handle:GetChildren() or {}) do if child:IsA("SpecialMesh") then mesh = child end end
		-- This RCCService can't draw layered clothing, and a mesh it couldn't load would show as a block.
		if not mesh or (mesh.MeshType == Enum.MeshType.FileMesh and mesh.MeshId == "") then return end
		object.Parent = character
		worn = true
	elseif object:IsA("CharacterAppearance") then
		object.Parent = character
		worn = true
	end
end
local missing = {}
for _, item in pairs(ITEMS) do
	worn, plain = false, false
	for _, object in pairs(load(item[1])) do pcall(use, object) end
	if not worn or plain then missing[#missing + 1] = item[1] end
end
local head = character.Head
local camera = Instance.new("Camera", character)
camera.Name = "ThumbnailCamera"
camera.CameraType = Enum.CameraType.Scriptable
workspace.CurrentCamera = camera
local function picture(view, from, to, size)
	camera.FieldOfView = view
	camera.CoordinateFrame = CFrame.new(from, to)
	return game:GetService("ThumbnailGenerator"):Click("PNG", size, size, true)
end
-- The character faces -Z, so turn 0 looks at its front from slightly to one side.
local center = character.Torso.Position + Vector3.new(0, -0.05, 0)
local function around(turn, size)
	return picture(30, (CFrame.new(center) * CFrame.Angles(0, turn, 0) * CFrame.new(0, 1.8, -12.6)).p, center, size)
end
if MODE == "spin" then
	local frames = {}
	for i = 0, FRAMES - 1 do frames[#frames + 1] = around(FRONT + i * 2 * math.pi / FRAMES, 352) end
	return unpack(frames)
end
return around(FRONT, 420), picture(30, (head.CFrame * CFrame.new(-1.3, 0.35, -4.6)).p, head.CFrame * Vector3.new(0, 0.05, 0), 420), table.concat(missing, ",")
