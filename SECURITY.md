# Security

- Passwords are hashed with bcrypt.
- Access tokens are short-lived JWTs.
- Refresh tokens are stored hashed in `user_sessions`.
- Permissions are enforced on the API, not only in the mobile UI.
- Jotform API keys stay in backend environment variables.
- Development secrets in `.env.example` must be replaced before shared use.
- The mobile app stores tokens in Expo SecureStore.
