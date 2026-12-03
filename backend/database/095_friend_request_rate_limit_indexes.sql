CREATE INDEX idx_social_requests_friend_sender_created
ON social_requests (requester_user_id, created_at DESC)
WHERE request_type = 'friend';

CREATE INDEX idx_social_requests_friend_rejected_pair
ON social_requests (requester_user_id, target_user_id, responded_at DESC)
WHERE request_type = 'friend' AND status = 'rejected';
