# Authnest

Authnest is an advanced authentication platform designed specifically for B2B SaaS applications. It provides a secure and customizable social login solution that allows businesses to control and manage user access based on email domains, individual addresses, and other criteria.

## Features

- **Domain-based Access Control**: Manage user access by allowing or blocking specific email domains.
- **Email Filtering**: Allow or block individual email addresses for granular control.
- **Email Providers Filtering**: Control access from major email providers and customize authentication options.
- **Disposable Email Filtering**: Block temporary email services to maintain user authenticity.
- **Single Email per User**: Option to limit users to one email per account.
- **Customizable Profile Fields**: Add business-specific information to user profiles.
- **Verified Emails Only**: Ensure user authenticity through email verification.
- **Flexible Authentication**: Works with any email provider while giving you complete control.
- **OAuth 2.0 Implementation**: Uses industry-standard protocols for authentication.

## Getting Started

### Prerequisites

- Node.js (v14 or later)
- Redis

### Installation

1. Clone the repository:

   ```
   git clone https://github.com/sathwik-mamidi/authnest.git
   ```

2. Install dependencies:

   ```
   cd authnest
   npm install
   ```

3. Set up environment variables:
   Copy the `.env.example` file to `.env` and fill in your configuration details.

4. Run the development server:
   ```
   npm run dev
   ```

## Usage

Refer to our [documentation](https://developer.authnest.com/docs) for detailed instructions on how to integrate Authnest into your application.

## Contributing

We welcome contributions! Please see our [Contributing Guide](CONTRIBUTING.md) for more details.

## License

This project is licensed under the [MIT License](LICENSE).

## Support

For support, please email support@authnest.com or visit our [support page](https://authnest.com/support).

## Acknowledgements

- [Express.js](https://expressjs.com/)
- [Redis](https://redis.io/)
- [JSON Web Tokens](https://jwt.io/)
- [Tailwind CSS](https://tailwindcss.com/)
