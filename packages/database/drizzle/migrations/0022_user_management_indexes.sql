CREATE INDEX IF NOT EXISTS "data_imports_user_id_idx" ON "data_imports" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_items_media_list_id_idx" ON "media_items" USING btree ("media_list_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_list_likes_user_id_idx" ON "media_list_likes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_list_views_user_id_idx" ON "media_list_views" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_lists_user_id_idx" ON "media_lists" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_ratings_user_id_idx" ON "media_ratings" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_reviews_user_id_idx" ON "media_reviews" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "recommendation_sessions_user_id_idx" ON "recommendation_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "release_subscriptions_user_id_idx" ON "release_subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_bans_user_id_idx" ON "user_bans" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_follows_following_id_idx" ON "user_follows" USING btree ("following_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_created_at_idx" ON "users" USING btree ("created_at");