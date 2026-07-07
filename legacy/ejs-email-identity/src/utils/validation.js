function validateEmail(prefix) {
    console.log('validateEmail input:', prefix);

    const errors = [];

    // Check if prefix exists and is not empty after trim
    if (!prefix || prefix.trim().length === 0) {
        console.log('validateEmail - empty prefix error');
        errors.push("Email prefix is required");
        return errors;
    }

    // Trim the input
    prefix = prefix.trim();
    console.log('validateEmail - after trim:', prefix);

    if (prefix.length > 64) {
        errors.push("Email prefix cannot be longer than 64 characters");
        return errors;
    }

    // Check first and last characters
    if (!/^[a-zA-Z0-9].*[a-zA-Z0-9]$/.test(prefix)) {
        errors.push("Must start and end with a letter or number");
        return errors;
    }

    // Check allowed characters
    if (!/^[a-zA-Z0-9._-]+$/.test(prefix)) {
        errors.push("Only letters, numbers, dots, underscores, and hyphens are allowed");
        return errors;
    }

    // Check consecutive dots
    if (prefix.includes('..')) {
        errors.push("Cannot contain consecutive dots");
        return errors;
    }

    console.log('validateEmail - returning errors:', errors);
    return errors;
}

module.exports = { validateEmail };