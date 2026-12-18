-- Influencer profile photo (DP).
-- Browser mein 160x160 JPEG tak chhota karke data URL (~10 KB) ke roop mein save hota hai.
-- DB mein isliye, kyunki Render ka disk har deploy par saaf ho jata hai.
ALTER TABLE influencers ADD COLUMN IF NOT EXISTS avatar TEXT NOT NULL DEFAULT '';
