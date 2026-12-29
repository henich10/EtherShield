// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

contract CertiChain is AccessControl {
    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");

    enum Status {
        NotFound,
        Valid,
        Revoked
    }

    struct Record {
        address issuer;
        uint64 issuedAt;
        bool revoked;
    }

    struct Batch {
        address issuer;
        uint64 issuedAt;
        uint32 count;
        bool revoked;
        string label;
    }

    mapping(bytes32 docHash => Record) private _records;
    mapping(bytes32 root => Batch) private _batches;
    mapping(bytes32 docHash => bool) private _revokedInBatch;

    event DiplomaIssued(bytes32 indexed docHash, address indexed issuer);
    event DiplomaRevoked(bytes32 indexed docHash, address indexed by);
    event BatchIssued(bytes32 indexed root, address indexed issuer, uint32 count, string label);
    event BatchRevoked(bytes32 indexed root, address indexed by);

    error AlreadyRegistered(bytes32 hash);
    error NotRegistered(bytes32 hash);
    error AlreadyRevoked(bytes32 hash);
    error EmptyHash();
    error NotIssuerOfRecord(address caller, address issuer);

    constructor(address admin) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ISSUER_ROLE, admin);
    }

    function issue(bytes32 docHash) external onlyRole(ISSUER_ROLE) {
        if (docHash == bytes32(0)) revert EmptyHash();
        if (_records[docHash].issuedAt != 0) revert AlreadyRegistered(docHash);

        _records[docHash] = Record(msg.sender, uint64(block.timestamp), false);
        emit DiplomaIssued(docHash, msg.sender);
    }

    function issueBatch(bytes32 root, uint32 count, string calldata label)
        external
        onlyRole(ISSUER_ROLE)
    {
        if (root == bytes32(0)) revert EmptyHash();
        if (_batches[root].issuedAt != 0) revert AlreadyRegistered(root);

        _batches[root] = Batch(msg.sender, uint64(block.timestamp), count, false, label);
        emit BatchIssued(root, msg.sender, count, label);
    }

    function revoke(bytes32 docHash) external onlyRole(ISSUER_ROLE) {
        Record storage r = _records[docHash];
        if (r.issuedAt != 0) {
            if (r.revoked) revert AlreadyRevoked(docHash);
            r.revoked = true;
        } else {
            if (_revokedInBatch[docHash]) revert AlreadyRevoked(docHash);
            _revokedInBatch[docHash] = true;
        }
        emit DiplomaRevoked(docHash, msg.sender);
    }

    function revokeBatch(bytes32 root) external onlyRole(ISSUER_ROLE) {
        Batch storage b = _batches[root];
        if (b.issuedAt == 0) revert NotRegistered(root);
        if (b.revoked) revert AlreadyRevoked(root);
        b.revoked = true;
        emit BatchRevoked(root, msg.sender);
    }

    function verify(bytes32 docHash)
        external
        view
        returns (Status status, address issuer, uint64 issuedAt)
    {
        Record memory r = _records[docHash];
        if (r.issuedAt == 0) return (Status.NotFound, address(0), 0);
        return (r.revoked ? Status.Revoked : Status.Valid, r.issuer, r.issuedAt);
    }

    function verifyInBatch(bytes32 docHash, bytes32[] calldata proof, bytes32 root)
        external
        view
        returns (Status status, address issuer, uint64 issuedAt)
    {
        Batch memory b = _batches[root];
        if (b.issuedAt == 0) return (Status.NotFound, address(0), 0);
        if (!MerkleProof.verifyCalldata(proof, root, leafOf(docHash))) {
            return (Status.NotFound, address(0), 0);
        }
        bool revoked = b.revoked || _revokedInBatch[docHash];
        return (revoked ? Status.Revoked : Status.Valid, b.issuer, b.issuedAt);
    }

    function getBatch(bytes32 root) external view returns (Batch memory) {
        return _batches[root];
    }

    function leafOf(bytes32 docHash) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(docHash));
    }
}
